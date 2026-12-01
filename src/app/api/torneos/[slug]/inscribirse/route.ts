import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { fetchJoinInfo, registerPlayerAndRound, FICHA_EN_BORRADOR } from '@/lib/data/tournaments/joinFlow'
import { resolverCourseHandicap } from '@/golf/core/course-handicap'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { courseDataDeInscripcion } from '@/golf/handicap-index-range'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  // Rate limit: 10 inscriptions per minute per user
  const rl = checkRateLimit(`inscribirse:${user.id}`, 10, 60_000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'rate_limited', message: 'Demasiados intentos. Espera un momento.' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  const admin = createAdminClient()
  let info: Awaited<ReturnType<typeof fetchJoinInfo>>
  try {
    info = await fetchJoinInfo(admin, params.slug, user.id)
  } catch (e) {
    // La base no respondió: no se sabe si tiene índice ni si ya está inscrito. 500 con mensaje (la pantalla lo muestra).
    void captureError(e, { context: 'inscribirse', level: 'error' })
    return NextResponse.json(
      { error: 'lookup_failed', message: 'No se pudo completar la inscripción. Intenta nuevamente.' },
      { status: 500 },
    )
  }
  // Borrador de otro organizador: no se inscribe ni se confirma nada (mismo 404 de siempre).
  if (!info || info === FICHA_EN_BORRADOR) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  if (info.alreadyRegistered)
    return NextResponse.json(
      { error: 'already_registered', message: 'Ya estás inscrito en este torneo.' },
      { status: 409 }
    )

  // Invariante CERO FALLOS: sin índice de handicap el neto sale corrupto (net = gross).
  // La UI ya bloquea el caso normal, pero el write-path es la puerta real — igual que
  // el cupo, que se enforcea en la UI Y atómicamente en el RPC. Se rechaza acá también
  // (POST directo / estado rancio / carrera). `== null` deja pasar índice 0 y plus (<0)
  // legítimos. Sólo aplica a la auto-inscripción del jugador: el organizador inscribe
  // invitados sin índice por otras rutas (por eso el guard vive acá, no en enrollPlayer).
  if (info.profile?.indice == null)
    return NextResponse.json(
      {
        error: 'missing_index',
        message: 'Necesitas tu índice de handicap para inscribirte. Cárgalo en tu perfil y vuelve por este link.',
      },
      { status: 400 }
    )

  // WHS: guardar ÍNDICE crudo. `resolveScoringCourseHcp(mode='whs')` recalcula
  // el course handicap usando el tee del jugador en scoring/leaderboard.
  // Legacy (raw): guardar COURSE HANDICAP pre-convertido porque
  // `resolveScoringCourseHcp(mode!='whs')` devuelve handicap_at_registration
  // directo sin recalcular.
  // Sin esta distinción, WHS sufre doble conversión: índice 15 en slope 142 →
  // CH 22 guardado → leaderboard calcula CH de "índice 22" → 31. Error: +9.
  const indice = info.profile?.indice ?? null
  const course = info.tournament.courses
  const isWhs = esModoHcpWhs(info.tournament.hcp_calc_mode)
  const handicapValue = indice != null
    ? isWhs
      ? indice
      : resolverCourseHandicap(indice, courseDataDeInscripcion(course))
    : null

  const result = await registerPlayerAndRound(admin, {
    tournamentId: info.tournament.id,
    torneo: info.tournament,
    userId: user.id,
    courseHandicap: handicapValue,
    // Congelado en players.genero: el tee (y el rating) de la fila VARONES o
    // DAMAS no puede depender de quién mira el board después.
    genero: info.profile?.genero ?? null,
  })

  if (!result.ok) {
    const status =
      result.reason === 'already_registered'
        ? 409
        : result.reason === 'not_inscribible'
        ? 409
        : result.reason === 'tournament_full'
        ? 409
        : result.reason === 'forbidden'
        ? 403
        : 400
    return NextResponse.json({ error: result.reason, message: result.message }, { status })
  }

  return NextResponse.json({ ok: true, playerId: result.playerId })
}
