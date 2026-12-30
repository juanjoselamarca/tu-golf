import type { SupabaseClient } from '@supabase/supabase-js'
import { equiposEnOrdenDeSalida, type EquipoDeRonda } from './orden-de-grupos'
import type { LeerIndicesDePerfil } from '@/lib/data/indices-de-perfil-lectura'
import { indiceVieneDelPerfil, type FilaIndice } from '@/golf/ronda-libre/permisos'
import type { ScrambleTeam, BestBallTeam } from '@/golf/formats'
import { isFollowableTeamCard } from '@/golf/notifications/tournament-follow'
import {
  resolverCourseData,
  type CourseData,
} from '@/golf/core/course-handicap'
import { hcpPctDeRonda, resolverHandicapDeJuego } from '@/golf/core/playing-handicap'
import {
  estadoDelEquipoFoursome,
  estadoDelEquipoScramble,
  estadoDelEquipoMejorBola,
  nombreConMarca,
  scoresQueCuentanEnMejorBola,
  type EstadoFueraDelRanking,
  type InscritoFuera,
} from '@/golf/leaderboard/fuera-del-ranking'

export interface ScrambleTeamsResult {
  teams: ScrambleTeam[]
  /**
   * Nombres de los jugadores por teamId (columna "Jugadores" y podio), con la marca
   * del WD/DQ ("Pedro Pérez · WD", `nombreConMarca`).
   */
  memberNames: Record<string, string[]>
  /** Hora de salida (ISO) por teamId: la del grupo del equipo (`salidasDeLosEquipos`). */
  salidaPorEquipo: Record<string, string | null>
  /** The group to follow for each team that can be followed (`followableGroupByTeam`). */
  followGroupByTeam: Record<string, string>
  /**
   * Equipos con un miembro WD/DQ (`estadoDelEquipoFoursome`). Sólo lo APLICA el
   * foursome (Regla 22: el equipo va al pie); en scramble el equipo sigue
   * rankeado con quien queda (decisión de Juanjo, 17-nov).
   */
  estadoPorEquipo: Record<string, EstadoFueraDelRanking>
  /** Scramble: equipos con TODOS sus miembros fuera (`estadoDelEquipoScramble`): van al pie. */
  estadoScramblePorEquipo: Record<string, EstadoFueraDelRanking>
}

export interface BestBallTeamsResult {
  teams: BestBallTeam[]
  /** Nombres de los jugadores por teamId, con la marca del WD/DQ (`nombreConMarca`). */
  memberNames: Record<string, string[]>
  /** Hora de salida (ISO) por teamId: la del grupo del equipo (`salidasDeLosEquipos`). */
  salidaPorEquipo: Record<string, string | null>
  /** The group to follow for each team that can be followed (`followableGroupByTeam`). */
  followGroupByTeam: Record<string, string>
  /** Equipos que van al pie: DQ por un descalificado o sin nadie compitiendo (`estadoDelEquipoMejorBola`). */
  estadoPorEquipo: Record<string, EstadoFueraDelRanking>
}

/**
 * Hora de salida de cada equipo: la del grupo cuya ronda es la del equipo (grupo = equipo, Padre-Hijo). La tabla la
 * muestra en la columna Thru mientras el equipo no juega ningún hoyo (LB Open 10-dic: el jugador busca su hora).
 */
export function salidasDeLosEquipos(
  equipos: readonly Pick<EquipoDeRonda, 'id' | 'ronda_id'>[],
  grupos: readonly { ronda_libre_id: string | null; tee_time?: string | null }[],
): Record<string, string | null> {
  const salidaDeLaRonda = new Map<string, string | null>()
  for (const g of grupos) if (g.ronda_libre_id && !salidaDeLaRonda.has(g.ronda_libre_id)) salidaDeLaRonda.set(g.ronda_libre_id, g.tee_time ?? null)
  return Object.fromEntries(equipos.map((e) => [e.id, salidaDeLaRonda.get(e.ronda_id) ?? null]))
}

/** A team is followed through its group's card, and only when that card is the team alone (`isFollowableTeamCard`). */
export function followableGroupByTeam(
  equipos: readonly Pick<EquipoDeRonda, 'id' | 'ronda_id'>[],
  grupos: readonly { id: string; ronda_libre_id: string | null }[],
): Record<string, string> {
  const groupOfRonda = new Map<string, string>()
  for (const g of grupos) if (g.ronda_libre_id && !groupOfRonda.has(g.ronda_libre_id)) groupOfRonda.set(g.ronda_libre_id, g.id)
  const teamsOfRonda = new Map<string, number>()
  for (const e of equipos) teamsOfRonda.set(e.ronda_id, (teamsOfRonda.get(e.ronda_id) ?? 0) + 1)
  const out: Record<string, string> = {}
  for (const e of equipos) {
    const groupId = groupOfRonda.get(e.ronda_id)
    if (groupId && isFollowableTeamCard(teamsOfRonda.get(e.ronda_id) ?? 0)) out[e.id] = groupId
  }
  return out
}

/** Estado WD/DQ por id de tarjeta: se lee UNA vez por armado del board (`leerEstadosFuera`). */
export type EstadoPorTarjeta = ReadonlyMap<string, InscritoFuera>
const SIN_ESTADOS: EstadoPorTarjeta = new Map()

type MiembroConIndice = FilaIndice & { user_id: string | null; handicap: number | null }

/**
 * Índice de una fila de la tarjeta de un torneo: miembro de best ball (scramble y
 * foursome no leen índices: usan el handicap de equipo guardado) y jugador del board
 * individual (`fetchRondaLibreJugadoresConCourseHcp`). FUENTE ÚNICA:
 * la tarjeta manda; el índice del perfil sólo si `indiceVieneDelPerfil` (jugador con
 * cuenta sin índice en la tarjeta). Sin nada, `null`: no tiene hándicap, que no es lo mismo que 0.
 */
export function indiceConocidoDelMiembro(j: MiembroConIndice, indicesDePerfil: ReadonlyMap<string, number>): number | null {
  if (indiceVieneDelPerfil(j)) return indicesDePerfil.get(j.user_id as string) ?? null
  return j.handicap
}

/**
 * El mismo índice para una mejor bola, que necesita un número por miembro. Un torneo por equipos en neto no inicia sin
 * todos los índices (`motivoSinIndice`): el 0 es solo para los que ya estaban en juego cuando se empezó a exigir.
 */
export function indiceDelMiembro(j: MiembroConIndice, indicesDePerfil: ReadonlyMap<string, number>): number {
  return indiceConocidoDelMiembro(j, indicesDePerfil) ?? 0
}

/**
 * Devuelve los equipos (grupo=equipo) de un torneo listos para
 * computeScrambleStandings. Lee el score compartido y el handicap de equipo
 * ALMACENADO desde `ronda_equipos` (no lee índices: el handicap de equipo lo
 * calculó quien creó el equipo). Omite grupos sin ronda iniciada. Defensivo: si
 * no hay equipos, devuelve vacío.
 *
 * Path: tournament_groups → ronda_libre_id → ronda_equipos (+ miembros) →
 * nombres de los jugadores (ronda_libre_jugadores).
 */
export async function fetchScrambleTeams(
  supabase: SupabaseClient,
  tournamentId: string,
  /** Estado WD/DQ por tarjeta. Sin él, nadie está fuera (scripts y tests de cálculo); el board lo pasa siempre (`armarEquiposDelBoard`). */
  porTarjeta: EstadoPorTarjeta = SIN_ESTADOS,
): Promise<ScrambleTeamsResult> {
  const empty: ScrambleTeamsResult = { teams: [], memberNames: {}, salidaPorEquipo: {}, followGroupByTeam: {}, estadoPorEquipo: {}, estadoScramblePorEquipo: {} }

  // 1) Grupos del torneo con su ronda_libre.
  const { data: groups, error: gErr } = await supabase
    .from('tournament_groups')
    .select('id, name, ronda_libre_id, sort_order, tee_time')
    .eq('tournament_id', tournamentId)
  // Un error de la base NO es "no hay equipos": se lanza (la vista lo muestra como
  // tabla no disponible). Armar equipos a medias daría nombres '?' y handicaps 0.
  if (gErr) throw gErr
  if (!groups) return empty

  const rondaIds = groups.map((g) => g.ronda_libre_id).filter((x): x is string => !!x)
  if (rondaIds.length === 0) return empty

  // 2) Equipos (ronda_equipos) de esas rondas + miembros.
  const { data: eqRows, error: eErr } = await supabase
    .from('ronda_equipos')
    .select('id, nombre, handicap_equipo, handicap_equipo_juego, scores, ronda_id, created_at, ronda_equipo_jugadores(jugador_id, orden)')
    .in('ronda_id', rondaIds)
  if (eErr) throw eErr
  if (!eqRows || eqRows.length === 0) return empty

  // 3) Jugadores de la ronda (nombre).
  const { data: rlj, error: rErr } = await supabase
    .from('ronda_libre_jugadores')
    .select('id, nombre')
    .in('ronda_id', rondaIds)
  if (rErr) throw rErr
  const rljById = new Map((rlj ?? []).map((j) => [j.id as string, j]))

  // 4) Map a ScrambleTeam + nombres.
  const teams: ScrambleTeam[] = []
  const memberNames: Record<string, string[]> = {}
  const estadoPorEquipo: Record<string, EstadoFueraDelRanking> = {}
  const estadoScramblePorEquipo: Record<string, EstadoFueraDelRanking> = {}

  // En el orden de salida: los que aún no salen quedan al pie en ese orden (`equiposEnOrdenDeSalida`).
  for (const eq of equiposEnOrdenDeSalida(eqRows as Array<typeof eqRows[number] & EquipoDeRonda>, groups)) {
    const members = ((eq.ronda_equipo_jugadores ?? []) as Array<{ jugador_id: string; orden: number }>)
      .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
    const id = eq.id as string
    teams.push({
      id,
      nombre: eq.nombre as string,
      scores: (eq.scores as Record<string, number>) ?? {},
      // El handicap de equipo que aplicó el scorer (consistencia con la tarjeta
      // en cancha): el completo (se muestra) y el que puntúa.
      teamHandicap: (eq.handicap_equipo as number | null) ?? null,
      teamHandicapJuego: (eq.handicap_equipo_juego as number | null) ?? null,
    })
    memberNames[id] = members.map((m) => {
      const j = rljById.get(m.jugador_id)
      return nombreConMarca((j?.nombre as string | undefined) || '?', porTarjeta.get(m.jugador_id)?.status)
    })
    const estado = estadoDelEquipoFoursome(members.map((m) => m.jugador_id), porTarjeta)
    if (estado) estadoPorEquipo[id] = estado
    const estadoScramble = estadoDelEquipoScramble(members.map((m) => m.jugador_id), porTarjeta)
    if (estadoScramble) estadoScramblePorEquipo[id] = estadoScramble
  }

  return { teams, memberNames, salidaPorEquipo: salidasDeLosEquipos(eqRows as EquipoDeRonda[], groups), followGroupByTeam: followableGroupByTeam(eqRows as EquipoDeRonda[], groups), estadoPorEquipo, estadoScramblePorEquipo }
}

/**
 * Devuelve los equipos best_ball de un torneo listos para
 * computeBestBallStandings. A diferencia de scramble/foursome (score COMPARTIDO
 * en `ronda_equipos.scores`), best_ball lee los scores INDIVIDUALES de cada
 * jugador desde `ronda_libre_jugadores.scores`; el motor toma la mejor bola neta
 * por hoyo.
 *
 * PARIDAD CON EL SCORER (CERO FALLOS): el neto del leaderboard debe coincidir
 * exacto con la tarjeta en cancha (BestBallTeamCard). Para lograrlo:
 *  - El handicap que alimenta `strokesRecibidosEnHoyo` es el COURSE HANDICAP por
 *    jugador (no el índice), vía `resolverCourseData` + `resolverCourseHandicap`
 *    — la MISMA función que usa el scorer (`getDotHcp` → cargarCourseData).
 *  - La precedencia del índice es idéntica a score-grupo:241 → `ronda_libre_jugadores.handicap`
 *    (snapshot al iniciar) PRIMERO, `profiles.indice` como fallback. Así un cambio
 *    de índice WHS a mitad de torneo no desincroniza tarjeta vs board.
 *  - `parTotal` es la suma del par real de `course_holes` (lo que usa el scorer),
 *    no `courses.par_total`.
 *
 * @param parTotal - par total derivado de course_holes (sum), para el course handicap.
 */
export async function fetchBestBallTeams(
  supabase: SupabaseClient,
  tournamentId: string,
  parTotal: number,
  /**
   * Lectura canónica de `profiles.indice` (`LeerIndicesDePerfil`, #509). OBLIGATORIA,
   * sin default al cliente del caller (#511): las pantallas públicas inyectan
   * `indicesDePerfil` (servicio, server-only); con el cliente del request un anónimo
   * recibe 0 filas SIN error y el neto saldría como gross.
   */
  leerIndices: LeerIndicesDePerfil,
  /** Estado WD/DQ por tarjeta. Sin él, nadie está fuera (scripts y tests de cálculo); el board lo pasa siempre (`armarEquiposDelBoard`). */
  porTarjeta: EstadoPorTarjeta = SIN_ESTADOS,
): Promise<BestBallTeamsResult> {
  const empty: BestBallTeamsResult = { teams: [], memberNames: {}, salidaPorEquipo: {}, followGroupByTeam: {}, estadoPorEquipo: {} }

  // 1) Grupos del torneo con su ronda_libre.
  const { data: groups, error: gErr } = await supabase
    .from('tournament_groups')
    .select('id, name, ronda_libre_id, sort_order, tee_time')
    .eq('tournament_id', tournamentId)
  // Un error de la base NO es "no hay equipos": se lanza (la vista lo muestra como
  // tabla no disponible). Armar equipos a medias daría nombres '?' y handicaps 0.
  if (gErr) throw gErr
  if (!groups) return empty

  const rondaIds = groups.map((g) => g.ronda_libre_id).filter((x): x is string => !!x)
  if (rondaIds.length === 0) return empty

  // 2) Rondas: course_id / holes / recorridos / tee por defecto / % de juego (para el handicap).
  const { data: rondas, error: rondasErr } = await supabase
    .from('rondas_libres')
    .select('id, course_id, holes, hoyo_inicio, recorridos, tees, hcp_pct')
    .in('id', rondaIds)
  // Sin la cancha de cada ronda el course handicap saldría de nada: el neto, mal.
  if (rondasErr) throw rondasErr
  const rondaById = new Map((rondas ?? []).map((r) => [r.id as string, r]))

  // 3) Equipos (ronda_equipos) → membresía. En best_ball `scores`/`handicap_equipo` no se usan.
  const { data: eqRows, error: eErr } = await supabase
    .from('ronda_equipos')
    .select('id, nombre, ronda_id, created_at, ronda_equipo_jugadores(jugador_id, orden)')
    .in('ronda_id', rondaIds)
  if (eErr) throw eErr
  if (!eqRows || eqRows.length === 0) return empty

  // 4) Jugadores de la ronda: scores individuales + tee + índice almacenado.
  const { data: rlj, error: rErr } = await supabase
    .from('ronda_libre_jugadores')
    .select('id, user_id, handicap, handicap_de_inscripcion, nombre, scores, tees, ronda_id')
    .in('ronda_id', rondaIds)
  if (rErr) throw rErr
  const rljById = new Map((rlj ?? []).map((j) => [j.id as string, j]))

  // 5) Índice WHS vivo (fallback cuando no hay handicap almacenado en la ronda).
  const userIds = Array.from(
    new Set((rlj ?? []).map((j) => j.user_id).filter((x): x is string => !!x)),
  )
  const indiceByUser = await leerIndices(userIds)

  // 6) Course handicap por jugador, cacheado por (course_id|tee|holes) — mismas
  //    claves que el scorer (con hoyo_inicio), mismo resolverCourseData → mismo resultado.
  const courseDataCache = new Map<string, CourseData | null>()
  async function courseHandicapFor(
    rondaId: string,
    playerTee: string | null,
    index: number,
  ): Promise<number> {
    const ronda = rondaById.get(rondaId)
    const courseId = (ronda?.course_id as string | null) ?? null
    const holesN = (ronda?.holes as number | null) ?? 18
    const recorridos = (ronda?.recorridos as string[] | null) ?? null
    const teeNorm = (playerTee || (ronda?.tees as string | null) || 'azul').toLowerCase()
    // 9 hoyos por el 10: ratings y par de la vuelta (la clave lo distingue de la ida).
    const hoyoInicio = (ronda?.hoyo_inicio as number | null) ?? 1
    const key = `${courseId}|${teeNorm}|${holesN}|${hoyoInicio}`
    if (!courseDataCache.has(key)) {
      courseDataCache.set(
        key,
        // Falla CERRADO (`lanzarSiFalla`): «no pude leer los ratings» no es «la cancha no los tiene»; con round(índice)
        // el neto del equipo saldría distinto al de la tarjeta. Quien llama decide cómo degradar (el en vivo: sin equipos
        // y sin caché).
        await resolverCourseData(supabase, courseId, teeNorm, holesN, parTotal, recorridos, { hoyoInicio, lanzarSiFalla: true }),
      )
    }
    // Misma fuente que el scorer. Best ball hereda el % del torneo (cada
    // jugador su bola); scramble/foursome heredan 100 (`hcpPctEfectivo`).
    return resolverHandicapDeJuego(index, courseDataCache.get(key) ?? null, holesN, hcpPctDeRonda(ronda ?? {}))
  }

  const teams: BestBallTeam[] = []
  const memberNames: Record<string, string[]> = {}
  const estadoPorEquipo: Record<string, EstadoFueraDelRanking> = {}

  // En el orden de salida: los que aún no salen quedan al pie en ese orden (`equiposEnOrdenDeSalida`).
  for (const eq of equiposEnOrdenDeSalida(eqRows as Array<typeof eqRows[number] & EquipoDeRonda>, groups)) {
    const members = ((eq.ronda_equipo_jugadores ?? []) as Array<{ jugador_id: string; orden: number }>)
      .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))

    const jugadores: BestBallTeam['jugadores'] = []
    // Con un DQ: sus golpes no cuentan en ningún hoyo; el WD conserva los que jugó
    // (Regla 23.4); y si un hoyo anotado queda sin compañero válido, el equipo es
    // DQ (Reglas 3.3c / 23.2b). Decisiones de Juanjo, 17-nov.
    const crudos: Array<{ id: string; scores: Record<string, number> }> = []
    for (const m of members) {
      const j = rljById.get(m.jugador_id)
      if (!j) continue
      // Precedencia idéntica al scorer (score-grupo:241): handicap almacenado primero.
      const index = indiceDelMiembro(j as MiembroConIndice, indiceByUser)
      const courseHcp = await courseHandicapFor(
        j.ronda_id as string,
        (j.tees as string | null) ?? null,
        index,
      )
      jugadores.push({
        id: j.id as string,
        nombre: (j.nombre as string | undefined) || '?',
        // El motor pasa este valor a strokesRecibidosEnHoyo → debe ser el course
        // handicap (golpes que recibe), NO el índice. Ver BestBallPlayer.handicapIndex.
        handicapIndex: courseHcp,
        scores: scoresQueCuentanEnMejorBola((j.scores as Record<string, number>) ?? {}, porTarjeta.get(j.id as string)?.status),
      })
      crudos.push({ id: j.id as string, scores: (j.scores as Record<string, number>) ?? {} })
    }
    if (jugadores.length === 0) continue

    const id = eq.id as string
    teams.push({ id, nombre: eq.nombre as string, jugadores })
    memberNames[id] = jugadores.map((p) => nombreConMarca(p.nombre, porTarjeta.get(p.id)?.status))
    const estado = estadoDelEquipoMejorBola(crudos, porTarjeta)
    if (estado) estadoPorEquipo[id] = estado
  }

  return { teams, memberNames, salidaPorEquipo: salidasDeLosEquipos(eqRows as EquipoDeRonda[], groups), followGroupByTeam: followableGroupByTeam(eqRows as EquipoDeRonda[], groups), estadoPorEquipo }
}
