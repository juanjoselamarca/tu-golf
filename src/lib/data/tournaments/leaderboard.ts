// src/lib/data/tournaments/leaderboard.ts
//
// Capa de datos para la vista pública `/torneo/[slug]`. Centraliza todas
// las queries que antes vivían inline en page.tsx (917 LOC). Reglas:
// - SOLO acceso a datos: sin lógica de scoring, sin transformaciones de
//   reglas de golf. Eso vive en `src/golf/leaderboard/`.
// - Recibe el cliente Supabase ya creado por page.tsx (no lo importa el
//   módulo para mantenerlo trivialmente testeable en jsdom si hace falta).

import { ESCALA_DE_18, escalaDelHcpVisible } from '@/golf/torneo/hcp-visible-del-torneo'
import { handicapOcultoSinSesion, indiceVieneDelPerfil } from '@/golf/ronda-libre/permisos'
import { indiceConocidoDelMiembro } from './teamLeaderboard'
import { captureError } from '@/lib/error-tracking'
import type {
  DBTournament,
  DBTournamentGroupRow,
  DBRondaLibreJugador,
  DBPlayer,
} from '@/app/torneo/[slug]/types'
import type { CourseHole, LegacyHcpContext, RoundLeaderboardContext } from '@/golf/leaderboard/types'
import { COURSE_TEE_COLUMNS, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { createClient } from '@/utils/supabase/server'
import type { LeerIndicesDePerfil } from '@/lib/data/indices-de-perfil-lectura'
import type { LeerNombresDePerfil } from '@/lib/data/nombres-de-perfil-lectura'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  parDeLaRondaDelTorneo,
  resolverCourseData,
  resolverHandicapDisplayDeRonda,
  type CourseData,
} from '@/golf/core/course-handicap'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { roundDiffersFromBase, type RoundPlayConfig } from '@/golf/tournament-rounds'
import { fetchAllRoundPlayConfigs, type TournamentForRounds } from './rounds'
import { fetchHoyosDelHcpVisiblePorTarjeta, hoyosDelHcpVisibleDe } from './hcp-visible-de-las-tarjetas'
import { COURSE_VARIANT_COLUMNS, getTeesWithGenderVariants } from '../course-tees'
import { JUGADOR_EN_TABLA_STATUSES, JUGADOR_FUERA_STATUSES } from '@/golf/tournament-status'
import { HCP_PCT_DEFAULT, hcpPctDeRonda, hcpPctEfectivo, resolverHandicapDeJuego } from '@/golf/core/playing-handicap'
import { tablaStablefordDelTorneo } from '@/golf/formats/tabla-stableford'

/** Lista PostgREST para `.not('status', 'in', …)`: los inscritos sin retirados ni descalificados. */
const JUGADOR_FUERA_IN = `(${JUGADOR_FUERA_STATUSES.map((e) => `"${e}"`).join(',')})`

/** Cliente Supabase server-side. Atado al createClient real para que el
 *  tipo coincida 1:1 con lo que devuelve `createClient()` en page.tsx.
 *  Exportado para que la capa de navegador (`scoring.ts`) pueda reusar los
 *  helpers de acá con un solo cast, en vez de duplicar la query. */
export type Client = Awaited<ReturnType<typeof createClient>>

// `*`: además de lo que muestra la ficha, `course_id`, `tees`, `hcp_calc_mode`, `hcp_pct` (los pide
// `fetchRoundContexts`) y `stableford_points` (20261219120000), que puede no estar todavía en la base: nombrarla
// rompería la ficha de TODO torneo. Sin la columna se puntúa con la oficial.
const TOURNAMENT_SELECT =
  '*, ' +
  'courses(id, nombre, ciudad, par_total, slope_rating, course_rating, fedegolf_club_id)'

export async function fetchTournamentBySlug(
  supabase: Client,
  slug: string,
): Promise<DBTournament | null> {
  const { data, error } = await supabase
    .from('tournaments')
    .select(TOURNAMENT_SELECT)
    .eq('slug', slug)
    .single()

  // "No existe" y "no pude preguntar" NO son lo mismo. El caller hace
  // notFound() sobre null, y un 404 no invita a reintentar — invita a cerrar la
  // app. Un blip de red durante un torneo en vivo NO puede convertirse en
  // "esta página no existe" (CERO FALLOS). PGRST116 = 0 filas → null legítimo
  // (inexistente, o invisible por RLS). Cualquier otro error se propaga para
  // que Next renderice error.tsx, que sí ofrece reintento.
  if (error && error.code !== 'PGRST116') throw error

  return (data as unknown as DBTournament | null) ?? null
}

/** Cuenta jugadores activos (no withdrawn/disqualified) de un torneo. */
export async function fetchEnrolledPlayerCount(
  supabase: Client | SupabaseClient,
  tournamentId: string,
): Promise<number> {
  const { count } = await supabase
    .from('players')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .not('status', 'in', JUGADOR_FUERA_IN)
  return count ?? 0
}

/** Nombres de jugadores inscritos (máx 50). Para la vista pública abierta.
 *  `leerNombres`: el embed `profiles(name)` llega null con un visor ANÓNIMO (la
 *  policy SELECT de `profiles` es `TO authenticated`) y la lista quedaba en
 *  "Jugador, Jugador, Jugador…". El caller de servidor inyecta `nombresDePerfil`. */
export async function fetchEnrolledPlayerNames(
  supabase: Client | SupabaseClient,
  tournamentId: string,
  leerNombres: LeerNombresDePerfil,
): Promise<string[]> {
  const { data } = await supabase
    .from('players')
    .select('user_id, player_name, profiles(name)')
    .eq('tournament_id', tournamentId)
    .not('status', 'in', JUGADOR_FUERA_IN)
    .limit(50)
  if (!data) return []
  const filas = data as unknown as Array<{ user_id: string | null; player_name: string | null; profiles: { name: string } | null }>
  const nombres = await nombresFaltantes(filas, leerNombres)
  return filas
    .map((p) => p.profiles?.name ?? (p.user_id ? nombres.get(p.user_id) : null) ?? p.player_name ?? 'Jugador')
    .filter(Boolean)
}

/** Nombres de perfil de las filas cuyo embed `profiles(name)` llegó vacío (visor
 *  anónimo). Una sola consulta de servicio para toda la tanda; vacío si no falta
 *  ninguno, así el visor CON sesión no paga una consulta extra. */
export async function nombresFaltantes(
  filas: ReadonlyArray<{ user_id?: string | null; profiles?: { name?: string | null } | null }>,
  leerNombres: LeerNombresDePerfil,
): Promise<ReadonlyMap<string, string>> {
  const ids = filas
    .filter((f) => !f.profiles?.name?.trim() && f.user_id)
    .map((f) => f.user_id as string)
  if (ids.length === 0) return new Map()
  try {
    return await leerNombres(ids)
  } catch (e) {
    // La lectura falla CERRADO (lanza) porque en el gemelo de índices un error
    // tragado publica el neto como gross. Acá no hay número que mentir: el
    // degradado honesto es "Jugador". Dejar subir el throw convertiría un blip
    // del servicio en la página de error de Next para el link público del
    // torneo — peor que antes del arreglo, cuando sólo salían nombres feos.
    void captureError(e, { context: 'leaderboard.nombresFaltantes', meta: { jugadores: ids.length } })
    return new Map()
  }
}

/**
 * Los hoyos de la cancha. Vacío = la cancha no los tiene cargados (los clubes de 27) y quien llama cae al par de la
 * ficha. Si la base falla, LANZA: no hay variante que devuelva [] ante un error, porque ese par de respaldo terminaba
 * GUARDADO en el hándicap del equipo y en el diferencial del historial (#1292).
 */
export async function fetchCourseHolesOLanza(supabase: Client, courseId: string): Promise<CourseHole[]> {
  const { data, error } = await supabase
    .from('course_holes')
    .select('numero, par, stroke_index')
    .eq('course_id', courseId)
    // Orden explícito (igual que el scorer). Las canchas 27/36h traen varias filas
    // por nº de hoyo y los consumidores dedupean con criterios opuestos: el mapa de
    // pares se queda con la ÚLTIMA fila y `parDeLosHoyosJugados` con la PRIMERA. Sin
    // ORDER BY el orden lo decide Postgres, así que el par contra el que se puntúa y
    // el que entra a la fórmula del handicap podían salir de recorridos distintos.
    .order('numero')
  if (error) throw error
  return (data as CourseHole[] | null) ?? []
}

// El viejo `buildFallbackCourseHoles` (cancha entera a par 4) lo reemplaza
// `hoyosDeLaVuelta` de `@/golf/courses/vueltas`, que además cubre el caso que
// ninguna de las copias cubría: una cancha de 9 hoyos en un torneo de 18 se
// recorre DOS VECES. Se importa de ahí en vez de re-exportarse con otro nombre:
// dos nombres para la misma función son dos conceptos aparentes.

// El par de la ronda lo contesta `parDeLaRondaDelTorneo` (`@/golf/core/course-handicap`).
// Acá vivía `sumParDedupByHole`, que deduplicaba por nº de hoyo pero NO acotaba
// a los hoyos que se juegan (un torneo de 9 sobre una cancha de 18 medía contra
// par 72) ni sabía caer al par de la cancha cuando `course_holes` está vacío
// —el caso de los tres clubes de 27—. Dos funciones para "el par de esta ronda"
// eran dos respuestas distintas en las mismas cuatro pantallas.

/** Ratings + catálogo de tees de una cancha, como los trae el embed. */
interface HcpCourseRow {
  /** `id`/`nombre`/`fedegolf_club_id`: para encontrar la variante de género hermana. */
  id?: string | null
  nombre?: string | null
  fedegolf_club_id?: number | null
  par_total: number | null
  slope_rating: number | null
  course_rating: number | null
  course_tees: CourseTeeRow[] | null
}

interface HcpContextRow {
  tees: string | null
  hcp_calc_mode: string | null
  /** `tournaments.hcp_pct` + lo que decide si aplica (`hcpPctEfectivo`). */
  hcp_pct: number | null
  modo_juego: string | null
  formato_juego: string | null
  format: string | null
  course_id: string | null
  /** Con el formato, deciden la escala del HCP visible (`escalaDelHcpVisible`). */
  hole_count: number | null
  hoyo_inicio?: number | null
  courses: HcpCourseRow | null
  /** `tournaments.stableford_points` (20261219120000). Ausente si la base todavía no tiene la columna: oficial. */
  stableford_points?: unknown
}

/** Columnas de `courses` que necesita el contexto de handicap. Fuente única. */
const HCP_COURSE_SELECT = `${COURSE_VARIANT_COLUMNS}, par_total, slope_rating, course_rating, course_tees(${COURSE_TEE_COLUMNS})`

/**
 * Los tees con los que se resuelve el tee de cada jugador: los de la cancha
 * PRIMERO y los de su variante de género (fila DAMAS de una VARONES, o al
 * revés) después. Sin la hermana, una jugadora en un torneo apuntado a la fila
 * VARONES —23 de 24 en prod— recibía el rating masculino de su tee.
 */
async function teesConVarianteDeGenero(supabase: Client, c: HcpCourseRow | null): Promise<CourseTeeRow[]> {
  const own = c?.course_tees ?? []
  if (!c?.id || !c.nombre) return own
  return getTeesWithGenderVariants(
    supabase as unknown as SupabaseClient,
    { id: c.id, nombre: c.nombre, fedegolf_club_id: c.fedegolf_club_id ?? null },
    own,
  )
}

/**
 * Proyección de una fila de `courses` al contexto. `par_total` es lo único
 * imprescindible: NO es un rating de fallback, es la SEÑAL DE ESCALA del #289
 * (`esEscalaDe18Hoyos`) y la usa también la rama del TEE, que corre aunque la
 * cancha no tenga slope/CR propios. Si acá se devolviera `null` por falta de
 * un rating, el par de la cancha se perdería y `computePlayerCourseHcp` caería
 * al par de la RONDA (36) — justo el valor ambiguo que #289 existe para no
 * usar — dejando el CR del tee sin partir: course handicap ~+36 y el board
 * otra vez peleado con la tarjeta.
 *
 * Los ratings ausentes viajan como 0, que es falsy: `computePlayerCourseHcp`
 * ya trata eso como "esta cancha no tiene ratings" y no usa el fallback de
 * cancha — el mismo comportamiento que tiene hoy el scorer, que recibe esas
 * columnas en null.
 */
function hcpContextDeCancha(
  row: Pick<HcpContextRow, 'tees' | 'hcp_calc_mode' | 'hcp_pct' | 'modo_juego' | 'formato_juego' | 'format' | 'stableford_points' | 'hole_count' | 'hoyo_inicio'>,
  c: HcpCourseRow | null,
  courseTees: CourseTeeRow[],
): LegacyHcpContext {
  return {
    mode: row.hcp_calc_mode,
    tees: row.tees,
    course:
      c?.par_total != null
        ? {
            par_total: c.par_total,
            slope_rating: c.slope_rating ?? 0,
            course_rating: c.course_rating ?? 0,
          }
        : null,
    courseTees,
    hcpPct: hcpPctEfectivo({ formato: row, modo: row.modo_juego, hcpPct: row.hcp_pct }),
    escala: escalaDelHcpVisible(row),
    tablaStableford: tablaStablefordDelTorneo(row),
  }
}

/**
 * FUENTE ÚNICA del contexto de course handicap del board público.
 *
 * Las pantallas del torneo (`/torneo`, `/en-vivo`, el Resumen) comparten motor
 * (`buildLeaderboardFromLegacy`) pero cada una arma sus propias queries. Si cada
 * una resolviera el tee/los ratings por su cuenta, volveríamos al problema que
 * este fix cierra: la misma pregunta ("¿con qué handicap se reparten los golpes
 * de este jugador?") contestada de N formas. Acá se contesta una vez.
 *
 * Una sola ida a la BD: el embed anidado trae los ratings de la cancha y su
 * catálogo de tees junto al torneo.
 *
 * `ronda` (opcional): la configuración YA RESUELTA de la ronda
 * (`fetchRoundPlayConfig`). Un torneo multi-ronda puede jugar cada ronda en
 * una cancha distinta; si la ronda pedida se juega en otra cancha que la
 * ronda 1, se traen los ratings y tees de esa cancha. Se recibe resuelta y no
 * un número para que el caller que ya la resolvió (`upsert_score`, que la
 * necesita también para los hoyos) no la resuelva dos veces. Sin `ronda`, o
 * para la ronda 1, es el contexto del torneo (su cancha), como siempre.
 *
 * "El torneo no tiene fila" y "no pude preguntar" NO son lo mismo — misma política
 * que `fetchTournamentBySlug`. Sin fila devuelve el contexto vacío (el board cae al
 * índice crudo, que es el comportamiento correcto de un torneo sin gate WHS). Un
 * ERROR se propaga: degradarlo a contexto vacío haría que el neto de una vuelta de
 * 9 hoyos salte al DOBLE de golpes y vuelva solo al siguiente refresh — el board
 * de un torneo en vivo parpadeando entre dos rankings es peor que una pantalla de
 * error con reintento.
 */
export async function fetchLegacyHcpContext(
  supabase: Client,
  tournamentId: string,
  ronda?: Pick<RoundPlayConfig, 'roundNumber' | 'courseId'> | null,
): Promise<LegacyHcpContext> {
  const { data, error } = await supabase
    .from('tournaments')
    // `*` y no la lista: `stableford_points` (20261219120000) puede no estar todavía en la base y nombrarla rompería
    // la lectura de TODO torneo. Con `*` la columna llega cuando existe y, si no, la tabla es la oficial.
    .select(`*, courses(${HCP_COURSE_SELECT})`)
    .eq('id', tournamentId)
    .maybeSingle()

  if (error) throw error
  if (!data) return { mode: null, tees: null, course: null, courseTees: [], hcpPct: HCP_PCT_DEFAULT, escala: ESCALA_DE_18 }
  const row = data as unknown as HcpContextRow

  const contextoDe = async (c: HcpCourseRow | null) =>
    hcpContextDeCancha(row, c, await teesConVarianteDeGenero(supabase, c))

  const otraCancha = ronda && ronda.roundNumber > 1 && ronda.courseId && ronda.courseId !== row.course_id
  if (!otraCancha) return contextoDe(row.courses)

  return contextoDe(await fetchHcpCourseRow(supabase, ronda.courseId!))
}

/** Ratings + tees de una cancha que NO es la del torneo (rondas 2..N). Lanza si la BD falla. */
async function fetchHcpCourseRow(supabase: Client, courseId: string): Promise<HcpCourseRow | null> {
  const { data, error } = await supabase
    .from('courses')
    .select(HCP_COURSE_SELECT)
    .eq('id', courseId)
    .maybeSingle()
  if (error) throw error
  return (data as unknown as HcpCourseRow | null) ?? null
}

/** Lo que el board necesita del torneo para armar los contextos por ronda. */
export interface TournamentForRoundContexts extends TournamentForRounds {
  tees: string | null
  hcp_calc_mode: string | null
  hcp_pct: number | null
  modo_juego: string | null
  formato_juego: string | null
  format: string | null
  /** Obligatorio: sin él, una copa de 9 por el 10 mostraría el HCP del Front. */
  hoyo_inicio: number | null | undefined
}

/**
 * Contexto propio (par, hoyos, catálogo, ratings/tees) de cada ronda que se
 * juega en OTRA cancha —o con otra cantidad de hoyos— que la ronda 1, por
 * `round_number`. Es lo que va en `TournamentLeaderboardContext.rounds`.
 *
 * Mapa vacío para un torneo de una ronda o que repite cancha: el motor usa el
 * contexto base y no cambia nada. Las rondas que sí difieren se resuelven con
 * las MISMAS fuentes que la ronda 1 (`fetchCourseHolesOLanza`, `hoyosDeLaVuelta`,
 * `parDeLaRondaDelTorneo`, `hcpContextDeCancha`): un torneo de 2 canchas no
 * puede tener dos maneras de calcular el par.
 *
 * Camino de BOARD: un error de la BD se PROPAGA (misma política que
 * `fetchLegacyHcpContext`). Degradarlo a "sin contexto" haría que la ronda 2
 * se puntúe con la cancha de la 1 en silencio.
 */
export async function fetchRoundContexts(
  supabase: Client,
  tournament: TournamentForRoundContexts,
): Promise<Map<number, RoundLeaderboardContext>> {
  const out = new Map<number, RoundLeaderboardContext>()
  if ((tournament.total_rounds ?? 1) <= 1) return out

  const configs = await fetchAllRoundPlayConfigs(supabase as unknown as SupabaseClient, tournament)
  const base = configs[0]
  const distintas = configs.slice(1).filter((r) => roundDiffersFromBase(base, r))
  if (distintas.length === 0) return out

  // Una cancha puede repetirse en varias rondas (A, B, A, B): se resuelve una vez.
  interface CanchaResuelta { catalogo: CourseHole[]; course: HcpCourseRow | null; tees: CourseTeeRow[] }
  const porCancha = new Map<string, Promise<CanchaResuelta>>()
  const cargarCancha = (courseId: string) => {
    let p = porCancha.get(courseId)
    if (!p) {
      p = Promise.all([fetchCourseHolesOLanza(supabase, courseId), fetchHcpCourseRow(supabase, courseId)]).then(
        async ([catalogo, course]) => ({
          catalogo,
          course,
          tees: await teesConVarianteDeGenero(supabase, course),
        }),
      )
      porCancha.set(courseId, p)
    }
    return p
  }

  const resueltas = await Promise.all(
    distintas.map(async (r: RoundPlayConfig) => {
      const { catalogo, course, tees } = r.courseId
        ? await cargarCancha(r.courseId)
        : { catalogo: [] as CourseHole[], course: null, tees: [] as CourseTeeRow[] }
      const ctx: RoundLeaderboardContext = {
        totalHoyos: r.holeCount,
        courseHoles: hoyosDeLaVuelta(catalogo, r.holeCount),
        parTotal: parDeLaRondaDelTorneo(catalogo, r.holeCount, course?.par_total),
        hcp: hcpContextDeCancha(tournament, course, tees),
        courseId: r.courseId,
      }
      return [r.roundNumber, ctx] as const
    }),
  )
  for (const [n, ctx] of resueltas) out.set(n, ctx)
  return out
}

/**
 * Los grupos del torneo. Un error se propaga (no se devuelve `[]`): sin grupos la ficha no sabe que el torneo juega
 * con tarjetas de grupo ni que es una copa, y mostraría otro resultado (el podio legacy) como si fuera el bueno.
 */
export async function fetchTournamentGroups(
  supabase: Client,
  tournamentId: string,
): Promise<DBTournamentGroupRow[]> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('id, ronda_libre_id, name, tee_time, sort_order, tournament_group_players(player_id, jugador_ronda_id)')
    .eq('tournament_id', tournamentId)
    // El orden del panel (orden-de-grupos.ts): `sort_order` puede repetirse, el id desempata.
    .order('sort_order')
    .order('id')
  if (error) throw error
  return (data as unknown as DBTournamentGroupRow[] | null) ?? []
}

export async function fetchRondaLibreJugadores(
  supabase: Client,
  rondaIds: string[],
): Promise<DBRondaLibreJugador[]> {
  if (rondaIds.length === 0) return []
  const { data, error } = await supabase
    .from('ronda_libre_jugadores')
    .select('id, nombre, user_id, scores, handicap, handicap_de_inscripcion, tees, ronda_id')
    .in('ronda_id', rondaIds)
  // Un error de la base NO es «no hay tarjetas»: un board vacío o con jugadores de menos sería un resultado falso.
  if (error) throw error
  return (data as unknown as DBRondaLibreJugador[] | null) ?? []
}

/**
 * Igual que `fetchRondaLibreJugadores` pero RESUELVE el `handicap` de cada jugador
 * de índice → COURSE HANDICAP por su tee, con los helpers canónicos
 * (`resolverCourseData` + `resolverHandicapDeJuego`) — los MISMOS que usa el scorer
 * en cancha (`getDotHcp` de score-grupo). Así el neto/stableford de la tabla pública
 * coincide EXACTO con la tarjeta del jugador en canchas reales (slope ≠ 113).
 *
 * Paridad con el scorer (y con `fetchBestBallTeams`, mismo patrón):
 *  - Resuelve por cada ronda su `course_id` / `holes` / `recorridos` (multi-loop
 *    27-36h) y el tee `j.tees || ronda.tees || 'azul'`.
 *  - Índice: `handicap` almacenado primero, luego `profiles.indice` (score-grupo:241).
 *  - `parTotal` = suma del par real de course_holes (lo pasa el caller), no la
 *    columna `courses.par_total`.
 *  - Cache de CourseData por `courseId|tee|holes`.
 *
 * El builder consume `j.handicap` tal cual, así que entregándolo ya como course
 * handicap el board queda correcto sin tocar el motor. Conserva `handicap_index`
 * (índice crudo) para el GWI. Sin cancha → `round(index)` (fallback del scorer).
 *
 * `leerIndices`: el índice de los jugadores con cuenta que no lo fijaron en la
 * tarjeta (así las inserta `/api/torneos/[slug]/start`) NO se lee con `supabase`:
 * la policy SELECT de `profiles` es `TO authenticated` y un visor anónimo del
 * board público recibía 0 filas → índice 0 → el neto publicado como gross. El
 * caller de servidor inyecta `indicesDePerfil` (`@/lib/data/indices-de-perfil`);
 * se inyecta y no se importa porque este módulo también viaja al navegador.
 *
 * `lecturasObligatorias` (por defecto `true`): si no se puede leer la escala del HCP visible o los ratings de un tee,
 * lanza (nunca un CH = round(índice) publicado como si fuera el de la cancha: el en vivo responde 503 sin caché y el
 * push calla). Con `false` (la ficha de una copa, que solo usa las tarjetas para el pie de WD/DQ) la escala cae a 18 y
 * los ratings al índice, se reporta y la página no se cae por eso. Las tarjetas y las rondas lanzan siempre.
 */
export async function fetchRondaLibreJugadoresConCourseHcp(
  supabase: Client,
  rondaIds: string[],
  parTotal: number,
  leerIndices: LeerIndicesDePerfil,
  { lecturasObligatorias = true }: { lecturasObligatorias?: boolean } = {},
): Promise<DBRondaLibreJugador[]> {
  const jugadores = await fetchRondaLibreJugadores(supabase, rondaIds)
  if (jugadores.length === 0) return jugadores

  // Datos por ronda (course_id / holes / recorridos / tee por defecto / % de handicap de juego).
  // Sin las rondas el board calcularía al 100 % y sin cancha: distinto al scorer, en silencio.
  const { data: rondas, error: rondasErr } = await supabase
    .from('rondas_libres')
    .select('id, course_id, holes, hoyo_inicio, recorridos, tees, hcp_pct')
    .in('id', rondaIds)
  if (rondasErr) throw rondasErr
  const rondaById = new Map((rondas ?? []).map((r) => [r.id as string, r]))

  // Escala del HCP visible por tarjeta: en una copa de 9 hoyos, el de los 9 que se juegan (`handicap_display`). Si no
  // se puede leer, lanza (como las rondas, arriba): el board nunca publica el de 18 como si fuera el de la copa.
  const escalas = await fetchHoyosDelHcpVisiblePorTarjeta(
    supabase as unknown as SupabaseClient,
    (rondas ?? []).map((r) => ({ id: r.id as string, holes: (r.holes as number | null) ?? null })),
    { lanzarSiFalla: lecturasObligatorias },
  )

  // Índice WHS vivo: fallback SÓLO cuando la tarjeta no trae handicap (la tarjeta manda).
  const indiceByUser = await leerIndices(
    jugadores.filter(indiceVieneDelPerfil).map((j) => j.user_id as string),
  )

  const cache = new Map<string, CourseData | null>()
  const out: DBRondaLibreJugador[] = []
  for (const j of jugadores) {
    // Índice crudo: fuente única `indiceConocidoDelMiembro` (la tarjeta manda; el perfil sólo si
    // `indiceVieneDelPerfil`; sin nada, null) — la misma regla que el board de equipos y el scorer.
    const index = indiceConocidoDelMiembro(j, indiceByUser)
    if (index == null) {
      // No tiene hándicap: va null hasta el motor, que lo deja compitiendo solo en gross.
      out.push({ ...j, handicap: null, handicap_index: null, handicap_display: null, handicap_oculto_sin_sesion: handicapOcultoSinSesion(j) })
      continue
    }

    const ronda = rondaById.get(j.ronda_id)
    const courseId = (ronda?.course_id as string | null) ?? null
    // Fuera del `if`: el camino seguro de `resolverCourseHandicap` necesita
    // saber si la vuelta es de 9 hoyos incluso cuando no hay cancha vinculada.
    const holesN = (ronda?.holes as number | null) ?? 18
    let courseData: CourseData | null = null
    const tee = (j.tees || (ronda?.tees as string | null) || 'azul').toLowerCase()
    const recorridos = (ronda?.recorridos as string[] | null) ?? null
    if (courseId) {
      // 9 hoyos por el 10: ratings y par de la vuelta (la clave lo distingue de la ida).
      const hoyoInicio = (ronda?.hoyo_inicio as number | null) ?? 1
      const key = `${courseId}|${tee}|${holesN}|${hoyoInicio}`
      if (!cache.has(key)) {
        cache.set(
          key,
          await resolverCourseData(supabase as unknown as SupabaseClient, courseId, tee, holesN, parTotal, recorridos, {
            hoyoInicio, lanzarSiFalla: lecturasObligatorias,
          }),
        )
      }
      courseData = cache.get(key) ?? null
    }
    // El HCP a MOSTRAR sale de la fuente única que usan las tres pantallas de
    // ronda libre, también sin cancha vinculada (índice entero; en una copa de 9,
    // el de 9 del camino seguro, el mismo con el que puntúa). Acá corre
    // server-side, así que se le inyecta el loader con el cliente del request.
    const handicapDisplay = await resolverHandicapDisplayDeRonda(
      index,
      courseData,
      {
        courseId,
        tee,
        finalParTotal: parTotal,
        tieneRecorridos: !!recorridos?.length,
        hoyosDelHcpVisible: hoyosDelHcpVisibleDe(escalas, j.ronda_id),
      },
      cache,
      (cid, t, holes, par) =>
        resolverCourseData(supabase as unknown as SupabaseClient, cid!, t, holes, par, null, { lanzarSiFalla: lecturasObligatorias }),
    )
    out.push({
      ...j,
      handicap_index: index,
      // Handicap que PUNTÚA: el % que la tarjeta heredó del torneo (`hcp_pct`),
      // misma fuente que el scorer (`courseHandicapsDeRonda`).
      handicap: resolverHandicapDeJuego(index, courseData, holesN, hcpPctDeRonda(ronda ?? {})),
      handicap_display: handicapDisplay,
      handicap_oculto_sin_sesion: handicapOcultoSinSesion(j),
    })
  }
  return out
}

/** Columnas de `players` que consume `buildLeaderboardFromLegacy`. Exportada
 *  porque la capa de navegador (`scoring.ts`) alimenta el MISMO motor: dos
 *  copias de esta lista significan que un día el Resumen reparte un handicap distinto
 *  que `/torneo` — exactamente el bug que este board vino a cerrar. */
export const LEGACY_PLAYER_SELECT =
  'id, user_id, handicap_at_registration, player_name, category_id, tee_id, ' +
  // `default_tee_color`: eslabón "category" del fallback de tee. Existe en la
  // tabla desde la migración 20260925 (antes el embed devolvía 42703).
  // `genero` (congelado en players) y `categories.gender`: el género del
  // jugador, para elegir el tee de la fila VARONES o DAMAS (`playerGenderOf`).
  // NUNCA `profiles.genero`: no es legible por anon y el handicap del board
  // dependería de quién mira.
  'genero, profiles(name, indice), categories(name, default_tee_color, gender), ' +
  'rounds(id, status, total_gross, total_net, total_points, round_number, ' +
  'hole_scores(hole_number, gross_score))'

/** `leerNombres`: con un visor ANÓNIMO el embed `profiles(name)` llega null y
 *  `resolveLegacyPlayerName` caía a "Jugador" en TODAS las filas del board. El
 *  caller de servidor inyecta `nombresDePerfil` (servicio). */
export async function fetchLegacyPlayers(
  supabase: Client,
  tournamentId: string,
  leerNombres: LeerNombresDePerfil,
): Promise<DBPlayer[]> {
  const { data, error } = await supabase
    .from('players')
    .select(LEGACY_PLAYER_SELECT)
    .eq('tournament_id', tournamentId)
    .in('status', JUGADOR_EN_TABLA_STATUSES)
  // Camino de BOARD: un error se PROPAGA. Con [] el tablero saldría vacío, cacheable, en /live y por push.
  if (error) throw error
  const filas = (data as unknown as DBPlayer[] | null) ?? []
  const nombres = await nombresFaltantes(filas, leerNombres)
  if (nombres.size === 0) return filas
  return filas.map((p) => {
    const nombre = p.user_id ? nombres.get(p.user_id) : undefined
    if (!nombre || p.profiles?.name?.trim()) return p
    // El índice del embed se conserva tal cual: lo resuelve `fetchLegacyHcpContext`.
    return { ...p, profiles: { ...(p.profiles ?? { indice: null }), name: nombre } }
  })
}
