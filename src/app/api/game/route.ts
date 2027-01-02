import { createServerClient } from '@supabase/ssr'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'
import { upsertScore } from './actions'
import { finalizeRound, startNextRound } from './round-actions'
import { cancelTournament, openInscriptions, revertInscriptions, closeTournamentAction, reopenTournamentAction, reopenTarjetaAction } from './tournament-lifecycle-actions'
import { withdrawPlayer, disqualifyPlayer, reinstatePlayer } from './player-status-actions'
import { verifyGuestToken } from '@/lib/guest-token'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { captureError } from '@/lib/error-tracking'
import { fetchTorneoDeLaRonda } from '@/lib/data/tournaments/round-scope'
import { isUuid } from '@/lib/uuid'
import { esFalloTransitorioDeAuth } from '@/lib/auth/fallo-transitorio-auth'
import { CODIGO_INVITADO_NO_DUENO, CODIGO_JUGADOR_RETIRADO, CODIGO_TOKEN_INVITADO_INVALIDO, CODIGO_TORNEO_POR_GRUPOS } from '@/lib/api/codigos-game'
import { fetchJuegaConTarjetasDeGrupo } from '@/lib/data/tournaments/players'
import { jugadorFueraDelTorneo, torneoAceptaScores } from '@/golf/tournament-status'
import { getTournamentAccess, type TournamentAccess } from '@/lib/data/tournaments/access'
import { accessUnavailable } from '@/lib/api/tournament-access'

export const dynamic = 'force-dynamic'

/** 503: falla pasajera al leer la tarjeta; el scorer reintenta solo. */
const NO_PUDIMOS_VERIFICAR = 'No pudimos verificar la tarjeta. Intenta de nuevo.'
/** 503 al leer el torneo: corre para todas las acciones (cerrar, abrir inscripciones…), no solo las de tarjeta. */
const NO_PUDIMOS_LEER_EL_TORNEO = 'No pudimos leer el torneo. Intenta de nuevo.'

// Acciones que escriben sobre UNA tarjeta (`round_id`). El permiso se decide
// con el torneo del body, así que la tarjeta tiene que ser de ese torneo: si
// no, el organizador de cualquier torneo cargaba golpes o cerraba tarjetas de
// otro. El camino del invitado cruza lo mismo dentro de verifyGuestOwnership.
// Corre DESPUÉS de la autorización: a quien no es organizador ni jugador de la
// tarjeta no se le contesta distinto según exista o no (sin oráculo).
const ROUND_ACTIONS = ['upsert_score', 'finalize_round']

async function rechazoSiRondaAjena(
  svc: ReturnType<typeof serviceClient>,
  roundId: unknown,
  tournamentId: string,
): Promise<NextResponse | null> {
  if (!isUuid(roundId)) {
    return NextResponse.json({ error: 'round_id inválido' }, { status: 400 })
  }
  let torneoDeLaRonda: string | null
  try {
    torneoDeLaRonda = await fetchTorneoDeLaRonda(svc, roundId)
  } catch (err) {
    void captureError(err, { context: 'game-engine.round-scope', level: 'error', meta: { roundId, tournamentId } })
    // 503: fallo transitorio; el scorer del jugador lo reintenta y el del organizador avisa.
    return NextResponse.json({ error: NO_PUDIMOS_VERIFICAR }, { status: 503 })
  }
  if (torneoDeLaRonda !== tournamentId) {
    return NextResponse.json(
      { error: 'La tarjeta no pertenece a este torneo.', code: 'round_not_in_tournament' },
      { status: 404 },
    )
  }
  return null
}

/**
 * Un torneo que juega con tarjetas de grupo se anota SOLO en la ronda de cada grupo (lo que leen el leaderboard, el
 * en vivo y la copa). Un golpe o un cierre en `hole_scores` no contaría en ninguna parte y el jugador creería que
 * quedó guardado: 409 con `torneo_por_grupos` (rechazo permanente para los scorers). Lectura fallida → 503.
 */
async function rechazoSiJuegaPorGrupos(
  svc: ReturnType<typeof serviceClient>,
  tournamentId: string,
): Promise<NextResponse | null> {
  let porGrupos: boolean
  try {
    porGrupos = await fetchJuegaConTarjetasDeGrupo(svc, tournamentId)
  } catch (err) {
    void captureError(err, { context: 'game-engine.torneo-por-grupos', level: 'error', meta: { tournamentId } })
    return NextResponse.json({ error: NO_PUDIMOS_VERIFICAR }, { status: 503 })
  }
  if (!porGrupos) return null
  return NextResponse.json(
    { error: 'Este torneo se anota en la tarjeta de cada grupo.', code: CODIGO_TORNEO_POR_GRUPOS },
    { status: 409 },
  )
}

async function getAuthUser() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) => {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options as Parameters<typeof cookieStore.set>[2])
            )
          } catch {}
        },
      },
    }
  )
  try {
    const { data: { user }, error } = await supabase.auth.getUser()
    return { user, supabase, authCaido: !user && esFalloTransitorioDeAuth(error) }
  } catch {
    return { user: null, supabase, authCaido: true }
  }
}

function serviceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

/**
 * Verifica que el guest token corresponda al guestId, que el guestId sea dueño
 * del round_id declarado (vía pending_user_id en players) y que esa tarjeta sea
 * del torneo declarado (si no, el invitado esquivaba el congelamiento de su
 * torneo cerrado declarando otro activo). Retorna el playerId si todo pasa,
 * null si algo falla. El cruce va acá, después del token y en la misma lectura:
 * sin oráculo sin autenticar y sin una query extra por hoyo.
 */
/** La lectura de la tarjeta falló (red / timeout): no es "no autorizado", es reintentable (503). */
class LecturaTarjetaFallida extends Error {}

async function verifyGuestOwnership(
  svc: ReturnType<typeof serviceClient>,
  guestId: string,
  guestToken: string,
  roundId: string,
  tournamentId: string,
): Promise<{ playerId: string } | { rechazo: typeof CODIGO_TOKEN_INVITADO_INVALIDO | typeof CODIGO_INVITADO_NO_DUENO }> {
  // Token que no verifica ≠ tarjeta ajena: el scorer le dice cosas distintas a cada uno.
  if (!verifyGuestToken(guestId, guestToken)) return { rechazo: CODIGO_TOKEN_INVITADO_INVALIDO }
  const ajena = { rechazo: CODIGO_INVITADO_NO_DUENO } as const
  // `maybeSingle`: sin filas es null sin error; cualquier `error` es una falla de la base, no un permiso.
  const { data: round, error } = await svc
    .from('rounds')
    .select('player_id, tournament_id, players(pending_user_id)')
    .eq('id', roundId)
    .maybeSingle()
  if (error) throw new LecturaTarjetaFallida(error.message)
  if (round?.tournament_id !== tournamentId) return ajena
  const pendingUserId = (round?.players as unknown as { pending_user_id: string | null } | null)?.pending_user_id
  if (pendingUserId !== guestId || !round?.player_id) return ajena
  return { playerId: round.player_id }
}

/**
 * «No pude leer el torneo» no es «no existe». Con un 404 el scorer del organizador marca el hoyo como rechazo de
 * datos (`esRechazoDeDatos`) y ofrece descartar el golpe; un 503 lo deja reintentar.
 */
function torneoIlegible(error: unknown, context: string, tournamentId: string): NextResponse {
  void captureError(error, { context, level: 'error', meta: { tournamentId } })
  return NextResponse.json({ error: NO_PUDIMOS_LEER_EL_TORNEO }, { status: 503 })
}

export async function POST(request: NextRequest) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }
  // `null`, un número o un texto son JSON válido: sin esta guarda, desestructurarlos reventaba en un 500.
  if (body === null || typeof body !== 'object') {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }
  const { action, tournament_id } = body

  if (!action || typeof action !== 'string') {
    return NextResponse.json({ error: 'Acción requerida o no válida' }, { status: 400 })
  }

  // Validar tournament_id como UUID antes de cualquier query
  if (!isUuid(tournament_id)) {
    return NextResponse.json({ error: 'tournament_id inválido' }, { status: 400 })
  }

  // round_id malformado: 400 al tiro. Sin esto, Postgres respondía 22P02, la ruta lo tomaba por
  // falla pasajera (503) y el scorer reintentaba para siempre.
  if (action === 'upsert_score' && !isUuid(body.round_id)) {
    return NextResponse.json({ error: 'round_id inválido' }, { status: 400 })
  }

  // ── Guest scoring path (upsert_score ONLY) ──
  // Invitados sin cuenta envían x-guest-id + x-guest-token en vez de cookies de auth.
  // Solo se permite upsert_score — no acciones de organizador.
  const guestId = request.headers.get('x-guest-id')
  const guestToken = request.headers.get('x-guest-token')
  if (guestId && guestToken && action === 'upsert_score') {
    // Rate limit: 120 requests/min por jugador-ronda invitado
    const rlKey = `score-guest:${guestId}:${body.round_id}`
    const rl = checkRateLimit(rlKey, 120, 60_000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Demasiados envíos. Espera un momento.' },
        { status: 429, headers: rateLimitHeaders(rl) },
      )
    }

    const svc = serviceClient()

    // Verificar torneo
    const { data: tournament, error: torneoError } = await svc
      .from('tournaments')
      .select('organizer_id, status')
      .eq('id', tournament_id)
      .maybeSingle()
    if (torneoError) return torneoIlegible(torneoError, 'game-engine.guest-torneo', tournament_id)
    if (!tournament) return NextResponse.json({ error: 'Torneo no encontrado' }, { status: 404 })

    if (!torneoAceptaScores(tournament.status)) {
      return NextResponse.json(
        { error: 'El torneo no está activo. No se pueden registrar scores.', code: 'tournament_inactive' },
        { status: 409 },
      )
    }

    // Verificar que el guest token es válido y que el guestId es dueño de esta ronda
    let dueno: Awaited<ReturnType<typeof verifyGuestOwnership>>
    try {
      dueno = await verifyGuestOwnership(svc, guestId, guestToken, body.round_id, tournament_id)
    } catch (err) {
      void captureError(err, { context: 'game-engine.guest-ownership', level: 'error', meta: { roundId: body.round_id, tournamentId: tournament_id } })
      // Un 403 acá le diría al invitado "tu acceso ya no sirve" con la base caída.
      return NextResponse.json({ error: NO_PUDIMOS_VERIFICAR }, { status: 503 })
    }
    if ('rechazo' in dueno) {
      return NextResponse.json({ error: 'Token de invitado inválido o no autorizado', code: dueno.rechazo }, { status: 403 })
    }
    const { playerId } = dueno

    // Verificar que el jugador no esté retirado/descalificado
    const { data: guestPlayerStatus, error: guestStatusError } = await svc
      .from('rounds')
      .select('player_id, players(status)')
      .eq('id', body.round_id)
      .maybeSingle()
    if (guestStatusError) {
      // Con la base caída no se sabe si está retirado: no se deja escribir, pero es reintentable.
      void captureError(guestStatusError, { context: 'game-engine.guest-status', level: 'error', meta: { roundId: body.round_id, tournamentId: tournament_id } })
      return NextResponse.json({ error: NO_PUDIMOS_VERIFICAR }, { status: 503 })
    }
    const guestPlayerSt = (guestPlayerStatus?.players as unknown as { status: string | null } | null)?.status
    if (jugadorFueraDelTorneo(guestPlayerSt)) {
      return NextResponse.json(
        { error: 'Este jugador se ha retirado del torneo.', code: CODIGO_JUGADOR_RETIRADO },
        { status: 403 },
      )
    }

    const porGrupos = await rechazoSiJuegaPorGrupos(svc, tournament_id)
    if (porGrupos) return porGrupos

    // Sin userId: score_audit_log.changed_by exige un perfil y el invitado no tiene uno
    return upsertScore(svc, null, body)
  }

  // ── Authenticated path (original) ──
  const { user, supabase, authCaido } = await getAuthUser()
  // Auth caído no es "sin sesión": con 401 el scorer deja de reintentar y le pide login a quien ya lo tiene.
  if (authCaido) return NextResponse.json({ error: 'No pudimos verificar tu sesión. Intenta de nuevo.' }, { status: 503 })
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión para continuar' }, { status: 401 })

  // Rate limit para upsert_score: 120 requests/min por jugador-ronda
  if (action === 'upsert_score') {
    const rlKey = `score:${user.id}:${body.round_id}`
    const rl = checkRateLimit(rlKey, 120, 60_000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Demasiados envíos. Espera un momento.' },
        { status: 429, headers: rateLimitHeaders(rl) },
      )
    }
  }

  // Verify tournament exists
  const { data: tournament, error: torneoError } = await supabase
    .from('tournaments')
    .select('status')
    .eq('id', tournament_id)
    .maybeSingle()
  if (torneoError) return torneoIlegible(torneoError, 'game-engine.torneo', tournament_id)

  if (!tournament) {
    return NextResponse.json({ error: 'Torneo no encontrado' }, { status: 404 })
  }

  // Block scoring on inactive tournaments
  if (!torneoAceptaScores(tournament.status) && action === 'upsert_score') {
    return NextResponse.json(
      { error: 'El torneo no está activo. No se pueden registrar scores.', code: 'tournament_inactive' },
      { status: 409 },
    )
  }

  // Score freeze: torneo cerrado → ninguna acción que modifique scores o rondas
  const scoreModifyingActions = ['upsert_score', 'finalize_round', 'start_next_round']
  if (tournament.status === 'closed' && scoreModifyingActions.includes(action)) {
    return NextResponse.json(
      { error: 'El torneo ya fue cerrado. Los scores son definitivos.' },
      { status: 403 },
    )
  }

  const svc = serviceClient()

  // Auth check: the round's own player, else play.run in the tournament. The player is checked first so a stroke never
  // waits on (nor fails with) the access read.
  // Retirar y deshacer el retiro deciden su permiso adentro (jugador, organizador o anotador de su tarjeta).
  const selfAuthActions = ['cancel_tournament', 'withdraw_player', 'reinstate_player']
  let isAllowed = false
  let isPlayerOut = false
  if (action === 'upsert_score') {
    const { round_id } = body
    const { data: round, error: roundError } = await supabase
      .from('rounds')
      .select('player_id, players(user_id, status)')
      .eq('id', round_id)
      .maybeSingle()
    if (roundError) {
      // Falla de la base, no de permiso: un 403 cortaría los reintentos del scorer.
      void captureError(roundError, { context: 'game-engine.player-auth', level: 'error', meta: { roundId: round_id, tournamentId: tournament_id } })
      return NextResponse.json({ error: NO_PUDIMOS_VERIFICAR }, { status: 503 })
    }
    const playerInfo = round?.players as unknown as { user_id: string; status: string | null } | null
    if (playerInfo?.user_id === user.id) {
      isPlayerOut = jugadorFueraDelTorneo(playerInfo.status)
      isAllowed = !isPlayerOut
    }
  }
  let access: TournamentAccess = { role: null, can: () => false }
  if (!isAllowed) {
    try {
      access = await getTournamentAccess(svc, { id: tournament_id }, user.id)
    } catch (err) {
      return accessUnavailable(err, 'game-engine.tournament-access')
    }
    isAllowed = access.can('play.run')
  }
  // Rechazar scores de jugador retirado/descalificado (quien maneja el juego sí puede anotarlos)
  if (isPlayerOut && !isAllowed) {
    return NextResponse.json(
      { error: 'Este jugador se ha retirado del torneo.', code: CODIGO_JUGADOR_RETIRADO },
      { status: 403 },
    )
  }
  if (!isAllowed && !selfAuthActions.includes(action)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  }

  if (ROUND_ACTIONS.includes(action)) {
    const rondaAjena = await rechazoSiRondaAjena(svc, body.round_id, tournament_id)
    if (rondaAjena) return rondaAjena
    const porGrupos = await rechazoSiJuegaPorGrupos(svc, tournament_id)
    if (porGrupos) return porGrupos
  }

  // Sin atajo de "el hoyo ya tiene ese valor" (antes, con `x-idempotency-key`, que ningún cliente manda): un
  // atajo que responde ok sin pasar por `guardar_hole_score` no registra la secuencia del guardado, y entonces
  // uno más viejo del mismo dispositivo que llega después sí entraría (ver upsertScore en actions.ts).

  // Dispatch to action handlers
  switch (action) {
    case 'upsert_score':
      return upsertScore(svc, user.id, body)
    case 'finalize_round':
      return finalizeRound(svc, tournament_id, body)
    case 'start_next_round':
      return startNextRound(svc, tournament_id, access)
    case 'open_inscriptions':
      return openInscriptions(svc, tournament_id, access, tournament.status)
    case 'revert_to_draft':
      return revertInscriptions(svc, tournament_id, access, tournament.status)
    case 'close_tournament':
      return closeTournamentAction(svc, tournament_id, access, tournament.status)
    case 'reopen_tournament':
      return reopenTournamentAction(svc, tournament_id, access, tournament.status)
    case 'reopen_tarjeta':
      return reopenTarjetaAction(svc, tournament_id, access, tournament.status, body)
    case 'cancel_tournament':
      return cancelTournament(svc, tournament_id, access, tournament.status)
    case 'withdraw_player':
      return withdrawPlayer(svc, user.id, tournament_id, access, tournament.status, body)
    case 'disqualify_player':
      return disqualifyPlayer(svc, user.id, tournament_id, access, tournament.status, body)
    case 'reinstate_player':
      return reinstatePlayer(svc, user.id, tournament_id, access, tournament.status, body)
    default:
      return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 })
  }
}
