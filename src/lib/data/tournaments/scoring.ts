// src/lib/data/tournaments/scoring.ts
//
// Capa de datos del scorer del organizador (`/organizador/[slug]/scoring`).
// La pantalla es un client component → cliente de NAVEGADOR. Reglas:
//  - SOLO acceso a datos. La lógica de golf vive en `src/golf/`.
//  - Los errores se PROPAGAN: "no hay jugadores" y "no pude preguntar" no son
//    lo mismo (misma política que `fetchTournamentBySlug`). Antes la página
//    tragaba el error y mostraba "Sin jugadores inscritos" — mentira con la que
//    ya nos quemamos una vez (embed `categories(default_tee_color)` → 400 →
//    pantalla vacía).

import type { SupabaseClient } from '@supabase/supabase-js'
import type { DBPlayer } from '@/app/torneo/[slug]/types'
import type { CourseHole, LegacyHcpContext, RoundLeaderboardContext } from '@/golf/leaderboard/types'
import type { ModoJuego, FormatoJuego } from '@/golf/core/rules'
import { COURSE_TEE_COLUMNS, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { CourseVariantRow } from '@/golf/courses/gender-variant'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import {
  esHandicapDeInscripcionValido,
  MENSAJE_HANDICAP_UN_DECIMAL,
  mensajeHandicapFueraDeRango,
  tieneUnDecimalComoMaximo,
  type RangoHandicap,
} from '@/golf/handicap-index-range'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import { COURSE_VARIANT_COLUMNS, getTeesWithGenderVariants } from '../course-tees'
import { fetchRoundPlayConfig } from './rounds'
import { JUGADOR_EN_TABLA_STATUSES } from '@/golf/tournament-status'
import {
  fetchLegacyHcpContext,
  fetchRoundContexts,
  LEGACY_PLAYER_SELECT,
  type Client,
  type TournamentForRoundContexts,
} from './leaderboard'

export interface ScoringRound {
  id: string
  status: string
  total_gross: number
  total_net: number
  total_points: number
  round_number: number
}

export interface ScoringPlayer {
  id: string
  /** `players.status`: el roster trae a todos (también WD/DQ y pendientes); juegan los aprobados. */
  status: string | null
  handicap_at_registration: number | null
  tee_id: string | null
  /** Eslabón "category" del fallback de tee (`resolvePlayerTee`) + género de la categoría. */
  categories: { default_tee_color: string | null; gender: string | null } | null
  /** user_id del jugador registrado. null para invitados. */
  user_id: string | null
  /** Nombre directo del invitado (tabla players). null para registrados. */
  player_name: string | null
  profiles: { name: string } | null
  /** `players.genero` ('M'|'F'), congelado al inscribirse: elige el tee de la fila VARONES o DAMAS. */
  genero: string | null
  rounds: ScoringRound[]
}

/** Ratings de una cancha como los consume el gate de handicap del scorer. */
export interface ScoringCourse {
  id: string
  nombre: string
  par_total: number
  slope_rating: number
  course_rating: number
}

export interface ScoringTournament {
  id: string
  name: string
  slug: string
  /** Cancha de la RONDA 1. Las rondas 2..N pueden jugarse en otra
   *  (`tournament_rounds`); `useScoringData` resuelve la de la ronda activa. */
  course_id: string | null
  date_start: string | null
  /** Columna legacy — el write-path del scorer la sigue leyendo. */
  format: string
  /** Las columnas que consume el BOARD (`/torneo`). El Resumen las necesita
   *  para armar el MISMO contexto que la vista pública. */
  modo_juego: ModoJuego | null
  formato_juego: FormatoJuego | null
  hole_count: number
  /** Por qué hoyo sale el torneo (con `*`): una copa de 9 por el 10 muestra el HCP del Back 9. */
  hoyo_inicio: number | null | undefined
  total_rounds: number
  tees: string | null
  hcp_calc_mode: string | null
  /** `tournaments.hcp_pct`: % del handicap con que se juega. Se usa SIEMPRE vía
   *  `hcpPctEfectivo` (scramble/foursome y gross → 100), nunca crudo. */
  hcp_pct: number | null
  /** Los torneos demo son spectator-only: el scorer del jugador redirige al board. */
  es_demo: boolean | null
  /** `tournaments.status`: el scorer del jugador sólo deja anotar en curso (`motivoSinScores`). */
  status: string | null
  /** `tournaments.stableford_points`: se lee SIEMPRE con `tablaStablefordDelTorneo`. Ausente sin la columna. */
  stableford_points?: unknown
  /** `tournaments.desempate` (con `*`; `undefined` sin la columna). Se lee con `desempateDelTorneo`. */
  desempate: string | null | undefined
  courses: ScoringCourse | null
}

export interface HoleScoreRow {
  hole_number: number
  gross_score: number | null
  putts: number | null
  fairway_hit: boolean | null
  gir: boolean | null
}

/** Columnas de `courses` del scorer. Fuente única: la ronda 1 (embed) y las
 *  rondas 2..N (`fetchScoringCourse`) tienen que traer lo mismo. */
const SCORING_COURSE_COLUMNS = 'id, nombre, par_total, slope_rating, course_rating'

// `*` y no la lista: `stableford_points` (20261219120000) puede no estar todavía en la base y nombrarla rompería la
// carga del scorer. Con `*` la tabla propia llega cuando la columna existe; si no, se puntúa con la oficial.
const SCORING_TOURNAMENT_SELECT = `*, courses(${SCORING_COURSE_COLUMNS})`

// Sin `pending_user_id`: es la credencial del invitado y la sesión ya no la lee
// (migración 20261102230000_players_ocultar_pending_user_id). El invitado ubica su fila con
// `fetchMiJugadorInvitado` (src/lib/data/tournaments/guest-player.ts).
// `categories(default_tee_color)`: eslabón "category" del fallback de tee.
// Hasta la migración 20260925 la columna no existía en prod y este embed
// devolvía 400 (pantalla vacía) — por eso estuvo fuera del SELECT.
const SCORING_ROSTER_SELECT =
  'id, status, handicap_at_registration, tee_id, user_id, player_name, genero, profiles(name), ' +
  'categories(default_tee_color, gender), ' +
  'rounds(id, status, total_gross, total_net, total_points, round_number)'

export async function fetchScoringTournament(
  supabase: SupabaseClient,
  slug: string,
): Promise<ScoringTournament | null> {
  const { data, error } = await supabase
    .from('tournaments')
    .select(SCORING_TOURNAMENT_SELECT)
    .eq('slug', slug)
    .single()

  // PGRST116 = 0 filas → null legítimo. Cualquier otro error se propaga: un blip
  // de red durante un torneo en vivo no puede volverse "Torneo no encontrado".
  if (error && error.code !== 'PGRST116') throw error
  return (data as unknown as ScoringTournament | null) ?? null
}

/** Sólo el `status` del torneo: el scorer del jugador lo consulta mientras espera que el organizador lo inicie. */
export async function fetchTournamentStatus(
  supabase: SupabaseClient,
  tournamentId: string,
): Promise<string | null> {
  const { data, error } = await supabase.from('tournaments').select('status').eq('id', tournamentId).single()
  if (error) throw error
  return (data as { status: string | null } | null)?.status ?? null
}

/** Roster COMPLETO del scorer (todos los status, orden de inscripción). Es la
 *  lista operativa del organizador; el board del Resumen usa su propio fetch
 *  (`fetchResumenBoardInputs`) con el MISMO filtro que la vista pública. */
export async function fetchScoringRoster(
  supabase: SupabaseClient,
  tournamentId: string,
): Promise<ScoringPlayer[]> {
  const { data, error } = await supabase
    .from('players')
    .select(SCORING_ROSTER_SELECT)
    .eq('tournament_id', tournamentId)
    .order('created_at')
  if (error) throw error
  return (data as unknown as ScoringPlayer[] | null) ?? []
}

/** Catálogo de la cancha: hoyos + tees, en paralelo. Las columnas de tee salen
 *  de `COURSE_TEE_COLUMNS` — si el scorer y el board pidieran listas distintas,
 *  calcularían el course handicap con datos distintos. Los tees traen además
 *  los de la variante de género de la cancha (fila DAMAS/VARONES hermana),
 *  igual que el board: es lo que permite elegir el tee del género del jugador. */
export async function fetchScoringCourseContext(
  supabase: SupabaseClient,
  courseId: string,
): Promise<{ holes: CourseHole[]; tees: CourseTeeRow[] }> {
  const [holesRes, teesRes, courseRes] = await Promise.all([
    supabase
      .from('course_holes')
      .select('numero, par, stroke_index')
      .eq('course_id', courseId)
      .order('numero'),
    supabase.from('course_tees').select(COURSE_TEE_COLUMNS).eq('course_id', courseId),
    supabase.from('courses').select(COURSE_VARIANT_COLUMNS).eq('id', courseId).maybeSingle(),
  ])
  if (holesRes.error) throw holesRes.error
  if (teesRes.error) throw teesRes.error
  if (courseRes.error) throw courseRes.error
  const own = (teesRes.data as unknown as CourseTeeRow[] | null) ?? []
  const course = courseRes.data as unknown as CourseVariantRow | null
  return {
    holes: (holesRes.data as CourseHole[] | null) ?? [],
    tees: course ? await getTeesWithGenderVariants(supabase, course, own) : own,
  }
}

/**
 * Ratings de una cancha que NO es la de la ronda 1 (rondas 2..N en otra
 * cancha). Mismas columnas que el embed del torneo. `null` si no existe.
 */
export async function fetchScoringCourse(
  supabase: SupabaseClient,
  courseId: string,
): Promise<ScoringCourse | null> {
  const { data, error } = await supabase
    .from('courses')
    .select(SCORING_COURSE_COLUMNS)
    .eq('id', courseId)
    .maybeSingle()
  if (error) throw error
  return (data as unknown as ScoringCourse | null) ?? null
}

/**
 * Todo lo que un scorer necesita de la cancha en que se juega UNA ronda:
 * hoyos expandidos, par, tees (con la variante de género) y el torneo con
 * `courses`/`hole_count` de ESA ronda (lo que consume el gate de handicap).
 */
export interface RoundScoringContext {
  roundNumber: number
  holeCount: number
  courseHoles: CourseHole[]
  parTotal: number
  courseTees: CourseTeeRow[]
  tournament: ScoringTournament
}

/**
 * FUENTE ÚNICA del contexto de scoring de la ronda N — la usan el scorer del
 * organizador y el del jugador. En un torneo multi-ronda cada ronda puede
 * jugarse en otra cancha: par, SI, tees y ratings con los que se puntúa la
 * ronda 2 son los de la cancha de la ronda 2.
 *
 * `base` (opcional): el catálogo crudo + tees de la cancha del torneo ya
 * cargados por el caller. Si la ronda se juega en esa misma cancha, se reusa
 * sin volver a la BD (cero viajes extra en un torneo de una ronda).
 */
export async function fetchRoundScoringContext(
  supabase: SupabaseClient,
  tournament: ScoringTournament,
  roundNumber: number,
  base?: { holes: CourseHole[]; tees: CourseTeeRow[] },
): Promise<RoundScoringContext> {
  const config = await fetchRoundPlayConfig(supabase, tournament, roundNumber)
  const holeCount = config.holeCount

  if (config.courseId === tournament.course_id && base) {
    return {
      roundNumber,
      holeCount,
      courseHoles: hoyosDeLaVuelta(base.holes, holeCount),
      parTotal: parDeLaRondaDelTorneo(base.holes, holeCount, tournament.courses?.par_total),
      courseTees: base.tees,
      tournament: { ...tournament, hole_count: holeCount },
    }
  }

  const [ctx, course] = await Promise.all([
    config.courseId
      ? fetchScoringCourseContext(supabase, config.courseId)
      : Promise.resolve({ holes: [] as CourseHole[], tees: [] as CourseTeeRow[] }),
    config.courseId ? fetchScoringCourse(supabase, config.courseId) : Promise.resolve(null),
  ])
  return {
    roundNumber,
    holeCount,
    courseHoles: hoyosDeLaVuelta(ctx.holes, holeCount),
    parTotal: parDeLaRondaDelTorneo(ctx.holes, holeCount, course?.par_total),
    courseTees: ctx.tees,
    tournament: { ...tournament, hole_count: holeCount, courses: course },
  }
}

export async function fetchRoundHoleScores(
  supabase: SupabaseClient,
  roundId: string,
  /** Corta la consulta (p. ej. el `AbortController` de la carga con plazo): sin esto, una red colgada la deja esperando para siempre. */
  signal?: AbortSignal,
): Promise<HoleScoreRow[]> {
  let consulta = supabase
    .from('hole_scores')
    .select('hole_number, gross_score, putts, fairway_hit, gir')
    .eq('round_id', roundId)
    .not('gross_score', 'is', null)
  if (signal) consulta = consulta.abortSignal(signal)
  const { data, error } = await consulta
  if (error) throw error
  return (data as HoleScoreRow[] | null) ?? []
}

/** Totales de una ronda tal como están en la base (los recalcula el servidor en cada guardado de hoyo). */
export async function fetchRoundTotals(
  supabase: SupabaseClient,
  roundId: string,
  signal?: AbortSignal,
): Promise<{ total_gross: number; total_net: number; total_points: number }> {
  let consulta = supabase.from('rounds').select('total_gross, total_net, total_points').eq('id', roundId)
  if (signal) consulta = consulta.abortSignal(signal)
  const { data, error } = await consulta.single()
  if (error) throw error
  return data as { total_gross: number; total_net: number; total_points: number }
}

/** Cuenta de hoyos con score para múltiples rondas (batch).
 *  Devuelve Map<round_id, filledHoleCount>. Una sola query. */
export async function fetchBulkRoundHoleCounts(
  supabase: SupabaseClient,
  roundIds: string[],
): Promise<Map<string, number>> {
  if (roundIds.length === 0) return new Map()
  const { data, error } = await supabase
    .from('hole_scores')
    .select('round_id, hole_number')
    .in('round_id', roundIds)
    .not('gross_score', 'is', null)
  if (error) throw error
  const counts = new Map<string, number>()
  for (const row of data ?? []) {
    counts.set(row.round_id, (counts.get(row.round_id) ?? 0) + 1)
  }
  return counts
}

/** La ruta rechazó el hándicap con un mensaje para el organizador (400 fuera de rango o decimales, 429, 404). */
export class HandicapNoGuardadoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HandicapNoGuardadoError'
  }
}

/** El hándicap ya no era el que vio el organizador (otro cambio llegó primero): el panel recarga. */
export class HandicapCambiadoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HandicapCambiadoError'
  }
}

/**
 * Handicap de inscripción de un jugador (lo edita el organizador desde Scoring →
 * Resumen, antes o después de iniciar el torneo). Este número REPARTE GOLPES en
 * el board y, con el torneo iniciado, en la tarjeta del grupo y el hándicap del
 * equipo: lo escribe la ruta del servidor (`PUT /api/torneos/[slug]/players/
 * [playerId]/handicap`, `editarHandicapInscrito`), que valida de nuevo y
 * propaga todo en una transacción. `esperado` es el valor que vio el organizador:
 * si ya no es ese, `HandicapCambiadoError` (409). Devuelve el valor que guardó la ruta y si quedó
 * pendiente la tabla de SI de su match (`avisoDeTablaDeSi`): re-guardar el mismo número la re-fija.
 *
 * Se valida también ACÁ, antes de la red: es la puerta por la que entraron a
 * prod los 7 jugadores con handicap entre −59 y −38 del torneo "a"
 * (12-may-2026, cerrado, 0 rondas). Rango: `rangoDeHandicapDeInscripcion`
 * (índice −10..54 en WHS; en raw, la imagen de la fórmula de la cancha).
 */
export async function updatePlayerHandicap(
  slug: string,
  playerId: string,
  value: number,
  esperado: number | null,
  rango: RangoHandicap,
  fetchImpl: typeof fetch = fetch,
): Promise<{ value: number; tarjetaPendiente: boolean }> {
  if (!esHandicapDeInscripcionValido(value, rango)) throw new Error(mensajeHandicapFueraDeRango(rango))
  if (!tieneUnDecimalComoMaximo(value)) throw new Error(MENSAJE_HANDICAP_UN_DECIMAL)
  const res = await fetchImpl(
    `/api/torneos/${encodeURIComponent(slug)}/players/${encodeURIComponent(playerId)}/handicap`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value, esperado }) },
  )
  const body = (await res.json().catch(() => null)) as { error?: string; value?: unknown; tablaDeSi?: string } | null
  if (res.ok) {
    if (typeof body?.value !== 'number') throw new Error('respuesta sin el valor guardado')
    return { value: body.value, tarjetaPendiente: body.tablaDeSi === 'pendiente' }
  }
  if (res.status === 409) throw new HandicapCambiadoError(body?.error || 'HTTP 409')
  // 4xx con mensaje de la ruta: es para el organizador. 5xx o sin mensaje: error genérico.
  if (res.status < 500 && body?.error) throw new HandicapNoGuardadoError(body.error)
  throw new Error(body?.error || `HTTP ${res.status}`)
}

/**
 * Inputs del board del Resumen — los MISMOS que consume la vista pública.
 *
 * `LEGACY_PLAYER_SELECT` (incluye `hole_scores`) + el filtro de status del board
 * + `fetchLegacyHcpContext`: idéntico a lo que arman `/torneo` y
 * `/en-vivo` antes de llamar a `buildLeaderboardFromLegacy`. Si el Resumen
 * armara su propia query, volveríamos al bug que este módulo cierra: el
 * organizador viendo números distintos a los del board público del MISMO torneo.
 *
 * El cast a `Client` es sólo de tipos:
 * `fetchLegacyHcpContext` está tipado contra el cliente de servidor, pero la
 * query es idéntica desde el navegador.
 */
export async function fetchResumenBoardInputs(
  supabase: SupabaseClient,
  tournament: TournamentForRoundContexts,
): Promise<{ dbPlayers: DBPlayer[]; hcp: LegacyHcpContext; rounds: Map<number, RoundLeaderboardContext> }> {
  const [playersRes, hcp, rounds] = await Promise.all([
    supabase
      .from('players')
      .select(LEGACY_PLAYER_SELECT)
      .eq('tournament_id', tournament.id)
      .in('status', JUGADOR_EN_TABLA_STATUSES),
    fetchLegacyHcpContext(supabase as unknown as Client, tournament.id),
    // Rondas en otra cancha que la 1: el Resumen puntúa cada ronda con SU
    // cancha, igual que el board público.
    fetchRoundContexts(supabase as unknown as Client, tournament),
  ])
  if (playersRes.error) throw playersRes.error
  return {
    dbPlayers: ((playersRes.data ?? []) as unknown) as DBPlayer[],
    hcp,
    rounds,
  }
}
