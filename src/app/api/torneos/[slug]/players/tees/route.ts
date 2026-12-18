// POST /api/torneos/[slug]/players/tees — «Confirmar los N sugeridos» del panel (crear torneo v4, pantalla 6).
// Una petición, UNA unidad del tope de cambios de tee (`tee-assign:`, el mismo del PATCH de un inscrito) y los mismos
// permisos (`players.manage`). La escritura y sus reglas viven en `confirmarTeesDelTorneo`.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { denyWithoutPermission } from '@/lib/api/tournament-access'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { CAMBIOS_POR_VENTANA, VENTANA_MS, MENSAJE_DEMASIADOS_CAMBIOS } from '@/lib/api/gestion-en-juego'
import { confirmarTeesDelTorneo, MENSAJE_NO_SE_CONFIRMARON } from '@/lib/data/tournaments/confirmar-tees'
import { MENSAJE_TEES_TORNEO_YA_EMPEZO } from '@/lib/torneo/confirmar-tees'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import type { TeeAConfirmar } from '@/golf/courses/tee-sugerido'
import { mensajeDeTeeInvalido } from '@/lib/data/tournaments/tee-del-inscrito'
import { avisoDeTablaDeSi } from '@/lib/data/tournaments/tabla-si-del-match'
import { createClient as createSessionClient } from '@/utils/supabase/server'

export const dynamic = 'force-dynamic'

/** Tope de inscritos por petición: holgado para cualquier torneo (el más grande de la app tiene ~150). */
const MAX_TEES = 400

const bodySchema = z.object({
  tees: z.array(z.object({ player_id: z.string().uuid(), tee_id: z.string().uuid() })).min(1).max(MAX_TEES)
    .refine((ts) => new Set(ts.map((t) => t.player_id)).size === ts.length, 'player_id repetido'),
})

const aCuerpo = (tees: TeeAConfirmar[]) => tees.map((t) => ({ player_id: t.playerId, tee_id: t.teeId }))

export async function POST(req: Request, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const { data: { user } } = await (await createSessionClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const rl = checkRateLimit(`tee-assign:${user.id}`, CAMBIOS_POR_VENTANA, VENTANA_MS)
  if (!rl.allowed) return NextResponse.json({ error: MENSAJE_DEMASIADOS_CAMBIOS }, { status: 429, headers: rateLimitHeaders(rl) })

  let raw: unknown
  try { raw = await req.json() } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }) }
  const parsed = bodySchema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: 'invalid_body', detail: parsed.error.flatten() }, { status: 400 })

  const svc = createAdminClient()
  const { data: t, error: errT } = await svc.from('tournaments').select('id, course_id, organizer_id, status').eq('slug', slug).maybeSingle()
  if (errT) {
    void captureError(errT, { context: 'api.players.confirmar_tees.torneo', meta: { slug } })
    return NextResponse.json({ error: MENSAJE_NO_SE_CONFIRMARON }, { status: 500 })
  }
  if (!t) return NextResponse.json({ error: 'tournament_not_found' }, { status: 404 })
  const torneo = t as { id: string; course_id: string | null; status: string | null }
  const denied = await denyWithoutPermission(svc, torneo, user.id, 'players.manage', { context: 'api.players.confirmar_tees.access' })
  if (denied) return denied
  // Iniciado, el tee de cada tarjeta ya se fijó: se cambia jugador por jugador, nunca en lote.
  if (!torneoSinEmpezar(torneo.status)) return NextResponse.json({ error: MENSAJE_TEES_TORNEO_YA_EMPEZO }, { status: 409 })

  const r = await confirmarTeesDelTorneo(
    svc, { id: torneo.id, course_id: torneo.course_id }, parsed.data.tees.map((x) => ({ playerId: x.player_id, teeId: x.tee_id })),
  )
  if (r.estado === 'tee_invalido') return NextResponse.json({ error: mensajeDeTeeInvalido(r.motivo) }, { status: 409 })
  if (r.estado === 'error') return NextResponse.json({ error: MENSAJE_NO_SE_CONFIRMARON }, { status: 500 })
  // El tee real de cada uno (incluido el que eligió otro organizador entre medio): el panel aplica eso.
  const tees = aCuerpo(r.tees)
  if (r.estado === 'parcial') return NextResponse.json({ error: MENSAJE_NO_SE_CONFIRMARON, tees, ...avisoDeTablaDeSi(r.tablaDeSi) }, { status: 500 })
  return NextResponse.json({ ok: true, tees, ...avisoDeTablaDeSi(r.tablaDeSi) })
}
