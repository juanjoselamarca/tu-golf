// src/app/api/torneos/[slug]/dos-formatos/route.ts
//
// «Torneo dos formatos»: el ORGANIZADOR vincula su torneo con otro suyo que se juega junto (una portada con dos
// botones, /evento/[slug]). GET = vínculo actual + torneos vinculables; POST = vincular; PATCH = nombre/orden;
// DELETE = desvincular. Escribe con la sesión del usuario: la RLS y el trigger de coherencia (los dos torneos del
// mismo dueño, permisos del usuario en ambos, un torneo en un solo evento) son la defensa de la base. Acá solo se
// valida tournament.edit en ESTE torneo; el otro lo decide el trigger (42501 → 403). El vínculo es del dueño
// (`organizer_id`), también cuando lo arma un admin.
// No usa `torneoDelOrganizador` (gestion-en-juego): esa lee con service_role y trae rate limit y copy de grupos.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { captureError } from '@/lib/error-tracking'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { denyWithoutPermission } from '@/lib/api/tournament-access'
import { memberTournamentIdsWith } from '@/lib/data/tournaments/access'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { NOMBRE_EVENTO_MAX } from '@/golf/torneo/dos-formatos'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import {
  actualizarVinculo,
  borrarVinculo,
  crearVinculo,
  ambosSinEmpezar,
  fetchEventoDelTorneo,
  listarTorneosVinculables,
  vinculoParaElPanel,
  type ErrorDelVinculo,
} from '@/lib/data/torneos-dos-formatos'

export const dynamic = 'force-dynamic'

const nombreSchema = z.string().trim().min(1).max(NOMBRE_EVENTO_MAX)
const postSchema = z.object({ otroTorneoId: z.string().uuid(), nombre: nombreSchema, esteArriba: z.boolean() })
const patchSchema = z.object({ nombre: nombreSchema, invertirOrden: z.boolean() })

// What `torneos_dos_formatos` asks of whoever links, in both tournaments (otherwise 42501 torneo_ajeno).
const LINK_PERMISSIONS = ['tournament.edit', 'members.manage'] as const

const STATUS_DEL_MOTIVO: Record<ErrorDelVinculo, number> = { ya_vinculado: 409, torneo_ajeno: 403, tope_admins: 409, no_disponible: 503, error: 500 }

type Contexto =
  | { ok: true; supabase: SupabaseClient; userId: string; ownerId: string; torneo: { id: string; date_start: string | null } }
  | { ok: false; res: NextResponse }

async function contextoDelOrganizador(slug: string): Promise<Contexto> {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, res: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) }
  const { data: torneo, error } = await supabase
    .from('tournaments')
    .select('id, organizer_id, date_start')
    .eq('slug', slug)
    .maybeSingle()
  if (error) {
    void captureError(error, { context: 'api.organizador.dos-formatos.torneo', meta: { slug } })
    return { ok: false, res: NextResponse.json({ error: 'db_error' }, { status: 500 }) }
  }
  if (!torneo) return { ok: false, res: NextResponse.json({ error: 'not_found' }, { status: 404 }) }
  const denied = await denyWithoutPermission(createAdminClient(), torneo, user.id, 'tournament.edit', {
    context: 'api.organizador.dos-formatos.access',
  })
  if (denied) return { ok: false, res: denied }
  return {
    ok: true,
    supabase,
    userId: user.id,
    ownerId: torneo.organizer_id,
    torneo: { id: torneo.id, date_start: torneo.date_start ?? null },
  }
}

/** The owner may link any of their tournaments; an admin only those where the base would let them (LINK_PERMISSIONS). */
async function vinculablesDelAdmin(ctx: { userId: string; ownerId: string }): Promise<string[] | undefined> {
  if (ctx.userId === ctx.ownerId) return undefined
  return memberTournamentIdsWith(createAdminClient(), ctx.userId, LINK_PERMISSIONS)
}

function limiteDeEscritura(userId: string): NextResponse | null {
  const rl = checkRateLimit(`dos-formatos:${userId}`, 30, 60 * 60 * 1000)
  if (rl.allowed) return null
  return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: rateLimitHeaders(rl) })
}

async function leerCuerpo<T>(req: NextRequest, schema: z.ZodType<T>): Promise<{ ok: true; body: T } | { ok: false; res: NextResponse }> {
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return { ok: false, res: NextResponse.json({ error: 'invalid_json' }, { status: 400 }) }
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) return { ok: false, res: NextResponse.json({ error: 'invalid_body' }, { status: 400 }) }
  return { ok: true, body: parsed.data }
}

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const ctx = await contextoDelOrganizador(slug)
  if (!ctx.ok) return ctx.res
  try {
    const evento = await fetchEventoDelTorneo(ctx.supabase, ctx.torneo.id)
    const candidatos = evento ? [] : await listarTorneosVinculables(ctx.supabase, ctx.ownerId, ctx.torneo, await vinculablesDelAdmin(ctx))
    return NextResponse.json({ vinculo: evento ? vinculoParaElPanel(evento) : null, candidatos })
  } catch (err) {
    void captureError(err, { context: 'api.organizador.dos-formatos.get', meta: { slug } })
    return NextResponse.json({ error: 'db_error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const ctx = await contextoDelOrganizador(slug)
  if (!ctx.ok) return ctx.res
  const limite = limiteDeEscritura(ctx.userId)
  if (limite) return limite
  const cuerpo = await leerCuerpo(req, postSchema)
  if (!cuerpo.ok) return cuerpo.res
  const { otroTorneoId, nombre, esteArriba } = cuerpo.body
  if (otroTorneoId === ctx.torneo.id) return NextResponse.json({ error: 'mismo_torneo' }, { status: 400 })
  // Un evento no se separa con un torneo empezado (DELETE): unir uno empezado o cerrado no tendría vuelta atrás.
  try {
    if ((await ambosSinEmpezar(ctx.supabase, [ctx.torneo.id, otroTorneoId])) === false) {
      return NextResponse.json({ error: 'empezado' }, { status: 409 })
    }
  } catch (err) {
    void captureError(err, { context: 'api.organizador.dos-formatos.post.status', meta: { slug } })
    return NextResponse.json({ error: 'db_error' }, { status: 500 })
  }

  const r = await crearVinculo(ctx.supabase, {
    organizerId: ctx.ownerId,
    nombre,
    primeroId: esteArriba ? ctx.torneo.id : otroTorneoId,
    segundoId: esteArriba ? otroTorneoId : ctx.torneo.id,
  })
  if (!r.ok) {
    if (r.motivo === 'error') void captureError(new Error(r.detalle ?? 'crear vinculo'), { context: 'api.organizador.dos-formatos.post', meta: { slug } })
    return NextResponse.json({ error: r.motivo }, { status: STATUS_DEL_MOTIVO[r.motivo] })
  }
  return GET(req, props)
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const ctx = await contextoDelOrganizador(slug)
  if (!ctx.ok) return ctx.res
  const limite = limiteDeEscritura(ctx.userId)
  if (limite) return limite
  const cuerpo = await leerCuerpo(req, patchSchema)
  if (!cuerpo.ok) return cuerpo.res
  try {
    const evento = await fetchEventoDelTorneo(ctx.supabase, ctx.torneo.id)
    if (!evento) return NextResponse.json({ error: 'sin_vinculo' }, { status: 404 })
    const { nombre, invertirOrden } = cuerpo.body
    const r = await actualizarVinculo(ctx.supabase, {
      id: evento.id,
      nombre,
      primeroId: invertirOrden ? evento.segundo.id : evento.primero.id,
      segundoId: invertirOrden ? evento.primero.id : evento.segundo.id,
    })
    if (!r.ok) {
      if (r.motivo === 'error') void captureError(new Error(r.detalle ?? 'actualizar vinculo'), { context: 'api.organizador.dos-formatos.patch', meta: { slug } })
      return NextResponse.json({ error: r.motivo }, { status: STATUS_DEL_MOTIVO[r.motivo] })
    }
    return GET(req, props)
  } catch (err) {
    void captureError(err, { context: 'api.organizador.dos-formatos.patch', meta: { slug } })
    return NextResponse.json({ error: 'db_error' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const ctx = await contextoDelOrganizador(slug)
  if (!ctx.ok) return ctx.res
  const limite = limiteDeEscritura(ctx.userId)
  if (limite) return limite
  try {
    const evento = await fetchEventoDelTorneo(ctx.supabase, ctx.torneo.id)
    // Con un torneo ya empezado, separar dejaría sin portada a los que siguen el evento en plena ronda (Fable 10-dic).
    if (evento && !(torneoSinEmpezar(evento.primero.status) && torneoSinEmpezar(evento.segundo.status))) {
      return NextResponse.json({ error: 'ya_empezo' }, { status: 409 })
    }
    if (evento) {
      const r = await borrarVinculo(ctx.supabase, evento.id)
      if (!r.ok) {
        void captureError(new Error(r.detalle ?? 'borrar vinculo'), { context: 'api.organizador.dos-formatos.delete', meta: { slug } })
        return NextResponse.json({ error: 'error' }, { status: 500 })
      }
    }
    return GET(req, props)
  } catch (err) {
    void captureError(err, { context: 'api.organizador.dos-formatos.delete', meta: { slug } })
    return NextResponse.json({ error: 'db_error' }, { status: 500 })
  }
}
