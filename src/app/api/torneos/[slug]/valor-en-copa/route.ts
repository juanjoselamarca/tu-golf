// src/app/api/torneos/[slug]/valor-en-copa/route.ts
//
// Valor por match de la copa (decisión 01-dic-2026). Solo el ORGANIZADOR del torneo.
//   GET   → { matches: [{ id, nombre, valor, capitanes }], disponible, bloqueado }
//   PATCH → { grupoId, valor, capitanes } cambia un match; { restablecer: true } vuelve todos a 1 sin marca.
// Los valores quedan fijos cuando algún match tiene un hoyo anotado: la ruta lo revisa antes (409 con mensaje claro) y
// el trigger `copa_valores_guard` lo exige igual (carrera, UPDATE directo). Sin la migración aplicada: 503.
// El PATCH comparte el tope de cambios del panel del organizador (`CAMBIOS_POR_VENTANA`, 429), igual que grupo, tee y
// hándicap de los inscritos: holgado para armar la copa entera, frena un bucle.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { CAMBIOS_POR_VENTANA, VENTANA_MS, MENSAJE_DEMASIADOS_CAMBIOS } from '@/lib/api/gestion-en-juego'
import { VALORES_DE_MATCH, type ValorDeMatch } from '@/golf/formats/copa-match-play'
import {
  copaValoresBloqueados, escribirValorEnCopa, leerMatchesConValor, MENSAJE_VALOR_EN_COPA, type CambioDeValorEnCopa,
} from '@/lib/data/tournaments/valor-en-copa'
import { denyWithoutPermission } from '@/lib/api/tournament-access'

export const dynamic = 'force-dynamic'

const valorSchema = z.number().refine((v): v is ValorDeMatch => (VALORES_DE_MATCH as readonly number[]).includes(v))
const bodySchema = z.union([
  z.object({ grupoId: z.string().uuid(), valor: valorSchema, capitanes: z.boolean() }).strict(),
  z.object({ restablecer: z.literal(true) }).strict(),
])

const STATUS = { sin_columnas: 503, bloqueado: 409, no_encontrado: 404 } as const

/** El torneo del slug si quien llama tiene tournament.edit; si no, la respuesta de rechazo. */
async function torneoDelOrganizador(slug: string) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false as const, rechazo: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) }
  const admin = createAdminClient()
  const { data: t, error } = await admin.from('tournaments').select('id, organizer_id').eq('slug', slug).maybeSingle()
  if (error) throw error
  if (!t) return { ok: false as const, rechazo: NextResponse.json({ error: 'tournament_not_found' }, { status: 404 }) }
  const denied = await denyWithoutPermission(admin, t as { id: string }, user.id, 'tournament.edit', {
    context: 'api.valor-en-copa.access',
  })
  if (denied) return { ok: false as const, rechazo: denied }
  return { ok: true as const, supabase, admin, userId: user.id, torneoId: (t as { id: string }).id }
}

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  try {
    const ctx = await torneoDelOrganizador(slug)
    if (!ctx.ok) return ctx.rechazo
    const [{ matches, disponible }, bloqueado] = await Promise.all([
      leerMatchesConValor(ctx.supabase, ctx.torneoId),
      copaValoresBloqueados(ctx.admin, ctx.torneoId),
    ])
    return NextResponse.json({ matches, disponible: disponible && bloqueado !== null, bloqueado: bloqueado === true })
  } catch (err) {
    void captureError(err, { context: 'api.torneo.valor-en-copa.get', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo leer el puntaje de la copa. Intenta de nuevo.' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const parsed = bodySchema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: 'invalid_body' }, { status: 400 })
  const cambio: CambioDeValorEnCopa = 'restablecer' in parsed.data
    ? { tipo: 'restablecer' }
    : { tipo: 'match', grupoId: parsed.data.grupoId, valor: parsed.data.valor as ValorDeMatch, capitanes: parsed.data.capitanes }

  try {
    const ctx = await torneoDelOrganizador(slug)
    if (!ctx.ok) return ctx.rechazo
    const rl = checkRateLimit(`valor-en-copa:${ctx.userId}`, CAMBIOS_POR_VENTANA, VENTANA_MS)
    if (!rl.allowed) {
      return NextResponse.json({ error: MENSAJE_DEMASIADOS_CAMBIOS }, { status: 429, headers: rateLimitHeaders(rl) })
    }
    const bloqueado = await copaValoresBloqueados(ctx.admin, ctx.torneoId)
    if (bloqueado === null) return NextResponse.json({ error: MENSAJE_VALOR_EN_COPA.sin_columnas }, { status: STATUS.sin_columnas })
    if (bloqueado) return NextResponse.json({ error: MENSAJE_VALOR_EN_COPA.bloqueado }, { status: STATUS.bloqueado })
    const resultado = await escribirValorEnCopa(ctx.supabase, ctx.torneoId, cambio)
    if (!resultado.ok) return NextResponse.json({ error: MENSAJE_VALOR_EN_COPA[resultado.motivo] }, { status: STATUS[resultado.motivo] })
    return NextResponse.json({ ok: true })
  } catch (err) {
    void captureError(err, { context: 'api.torneo.valor-en-copa.patch', level: 'error', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo guardar el puntaje. Intenta de nuevo.' }, { status: 500 })
  }
}
