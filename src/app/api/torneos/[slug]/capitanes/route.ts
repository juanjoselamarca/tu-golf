// src/app/api/torneos/[slug]/capitanes/route.ts
//
// Capitán de cada equipo de la copa (inbox 10-dic-2026: uno por equipo, no por match). Solo el ORGANIZADOR del torneo.
//   GET   → { equipos: [{ id, nombre, capitanId, jugadores: [{ id, nombre }] }], disponible }
//   PATCH → { categoriaId, playerId } designa al capitán del equipo; playerId null lo quita.
// Sin bloqueo al empezar la copa: el capitán no cambia el puntaje. La guarda `capitan_de_equipo_guard` exige que sea
// un jugador de ese equipo (409). Sin la migración aplicada: 503. Comparte el tope de cambios del panel (429).

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { CAMBIOS_POR_VENTANA, VENTANA_MS, MENSAJE_DEMASIADOS_CAMBIOS } from '@/lib/api/gestion-en-juego'
import { torneoDelOrganizador } from '@/lib/api/torneo-del-organizador'
import { escribirCapitanDeEquipo, leerEquiposConCapitan, MENSAJE_CAPITAN } from '@/lib/data/tournaments/capitanes-de-copa'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({ categoriaId: z.string().uuid(), playerId: z.string().uuid().nullable() }).strict()

const STATUS = { sin_columna: 503, fuera_del_equipo: 409, no_encontrado: 404 } as const

const acceso = (slug: string) => torneoDelOrganizador(slug, 'tournament.edit', 'api.capitanes.access')

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  try {
    const ctx = await acceso(slug)
    if (!ctx.ok) return ctx.rechazo
    return NextResponse.json(await leerEquiposConCapitan(ctx.supabase, ctx.torneoId))
  } catch (err) {
    void captureError(err, { context: 'api.torneo.capitanes.get', meta: { slug } })
    return NextResponse.json({ error: 'No se pudieron leer los capitanes. Intenta de nuevo.' }, { status: 500 })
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

  try {
    const ctx = await acceso(slug)
    if (!ctx.ok) return ctx.rechazo
    const rl = checkRateLimit(`capitanes:${ctx.userId}`, CAMBIOS_POR_VENTANA, VENTANA_MS)
    if (!rl.allowed) {
      return NextResponse.json({ error: MENSAJE_DEMASIADOS_CAMBIOS }, { status: 429, headers: rateLimitHeaders(rl) })
    }
    const resultado = await escribirCapitanDeEquipo(ctx.supabase, ctx.torneoId, parsed.data.categoriaId, parsed.data.playerId)
    if (!resultado.ok) return NextResponse.json({ error: MENSAJE_CAPITAN[resultado.motivo] }, { status: STATUS[resultado.motivo] })
    return NextResponse.json({ ok: true })
  } catch (err) {
    void captureError(err, { context: 'api.torneo.capitanes.patch', level: 'error', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo guardar el capitán. Intenta de nuevo.' }, { status: 500 })
  }
}
