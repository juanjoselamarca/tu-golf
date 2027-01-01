/**
 * Match Play Neto — formato hoyo a hoyo.
 *
 * Reglas R&A/USGA:
 * - Se juega 1v1 (individual match play)
 * - Se calcula la DIFERENCIA de course handicap entre ambos jugadores
 * - El jugador de mayor handicap recibe strokes = diferencia
 * - Los strokes se distribuyen por stroke index (SI 1 primero)
 * - Se compara score NETO hoyo a hoyo → won / lost / halved
 * - Si un jugador lleva más hoyos de ventaja que hoyos restantes → match terminado
 * - Resultado se expresa como "3&2", "1 UP", "All Square"
 */

import { strokesRecibidosEnHoyo } from '../core/scoring'
import { normalizedStrokeIndexByHole } from '../core/stroke-index'

// ─── Types ───

export type HoleResult = 'won_a' | 'won_b' | 'halved' | 'not_played' | 'conceded_a' | 'conceded_b'

export interface MatchHoleDetail {
  numero: number
  par: number
  strokeIndex: number
  grossA: number | null
  grossB: number | null
  /** Strokes que recibe el jugador que tiene mayor HCP (0 para el otro) */
  strokesA: number
  strokesB: number
  netoA: number | null
  netoB: number | null
  result: HoleResult
  /** Estado acumulado del match DESPUÉS de este hoyo: positivo = A arriba, negativo = B arriba */
  matchState: number
  /** true si el match ya estaba terminado antes de este hoyo */
  afterMatchEnd: boolean
}

/**
 * Golpes de ventaja que se juegan en un hoyo del match: los que recibe el que recibe (en match play individual solo
 * uno de los dos recibe, a la diferencia de course handicaps). Puede ser más de 1 (CH 5 vs 15 en 9 hoyos: 2 en el
 * SI 1). Lo usa la tira de hoyos del match, que marca el hoyo y no al jugador; nunca colapsarlo a sí/no (inbox 10-dic:
 * la tira mostraba 1 pelota con 2 golpes).
 */
export function golpesDeVentajaEnHoyo(h: Pick<MatchHoleDetail, 'strokesA' | 'strokesB'>): number {
  return Math.max(0, h.strokesA, h.strokesB)
}

/** Quién ganó un hoyo del match (también si se lo concedieron); null: empatado o sin jugar. */
export function ganadorDelHoyo(h: Pick<MatchHoleDetail, 'result'>): 'a' | 'b' | null {
  if (h.result === 'won_a' || h.result === 'conceded_b') return 'a'
  if (h.result === 'won_b' || h.result === 'conceded_a') return 'b'
  return null
}

/**
 * La letra con que se marca un hoyo ganado en la tira. Si los dos parten igual se distinguen: «Pe»/«Pa» (Pedro, Pablo)
 * o nombre y apellido «JL»/«JU» (dos Juan). Homónimos sin más datos: la letra, y los separa el color.
 */
export function inicialesDelDuelo(nombreA: string, nombreB: string): [string, string] {
  const partes = [nombreA, nombreB].map(n => n.trim().split(/\s+/).map(p => [...p]))
  const mayuscula = (letra: string | undefined) => letra?.toUpperCase() ?? ''
  const opciones = [
    (p: string[][]) => mayuscula(p[0][0]),
    (p: string[][]) => mayuscula(p[0][0]) + (p[0][1] ?? '').toLowerCase(),
    (p: string[][]) => mayuscula(p[0][0]) + mayuscula(p[1]?.[0]),
    (p: string[][]) => mayuscula(p[0][0]) + mayuscula(p[p.length - 1][0]),
  ]
  const par = (op: (p: string[][]) => string): [string, string] => [op(partes[0]) || 'A', op(partes[1]) || 'B']
  return opciones.map(par).find(([a, b]) => a !== b) ?? par(opciones[0])
}

export interface MatchResult {
  holes: MatchHoleDetail[]
  /** Hoyos jugados (con score de ambos) */
  holesPlayed: number
  /** Hoyos restantes en el recorrido */
  holesRemaining: number
  /** Estado actual: positivo = A arriba, negativo = B arriba, 0 = all square */
  state: number
  /** true si el match terminó antes del último hoyo */
  isFinished: boolean
  /** 'a' | 'b' | null (null = all square o en curso) */
  winner: 'a' | 'b' | null
  /** Texto del resultado: "3&2", "2&1", "1 UP", "All Square", "2 UP con 5 por jugar" */
  display: string
  /** Hoyos ganados por cada jugador */
  holesWonA: number
  holesWonB: number
  holesHalved: number
  /**
   * Dormie: un jugador lidera por EXACTAMENTE la cantidad de hoyos restantes.
   * Si pierde un solo hoyo, queda All Square; si gana uno, match terminado.
   * null cuando no aplica (all square, match terminado, o diferencia < holesRemaining).
   */
  dormie: 'a' | 'b' | null
}

export interface MatchPlayConfig {
  /** Course handicap del jugador A (ya ajustado por slope/CR). Ignorado si modo='gross'. */
  courseHandicapA: number
  /** Course handicap del jugador B (ya ajustado por slope/CR). Ignorado si modo='gross'. */
  courseHandicapB: number
  /** Total de hoyos del recorrido (9 o 18) */
  totalHoles: number
  /**
   * Modo de scoring: 'gross' ignora handicap completamente (no aplica diferencia),
   * 'neto' aplica la diferencia de course handicap (R&A Rule 6.2a).
   * Si no se especifica, default = 'neto' (backward compatibility).
   */
  modo?: 'gross' | 'neto'
  /**
   * Hoyos jugados EN ORDEN DE JUEGO (`hoyosDeLaRonda`). Manda sobre `totalHoles`
   * para elegir y ordenar los hoyos: una ronda de 9 desde el 10 juega 10..18 (sin
   * esto se tomaban los hoyos 1..9 y el match quedaba "All Square" para siempre),
   * y el orden importa porque el match se decide hoyo a hoyo (4&3). Default: los
   * primeros `totalHoles` por número (torneos, que siempre salen del 1).
   */
  hoyos?: readonly number[]
}

export interface MatchPlayNames {
  nombreA?: string
  nombreB?: string
}

// ─── Handicap: strokes que recibe cada jugador ───

/**
 * Calcula la diferencia de handicap para match play individual.
 * R&A Rule 6.2a: 100% de la diferencia de course handicaps.
 *
 * Retorna [strokesA, strokesB] donde uno es 0 y el otro es la diferencia.
 * Si ambos tienen el mismo handicap, ambos son 0.
 */
export function calcularDiferenciaHandicap(
  courseHandicapA: number,
  courseHandicapB: number
): [number, number] {
  const [a, b] = golpesALaDiferenciaDelMasBajo([courseHandicapA, courseHandicapB])
  return [a, b]
}

/**
 * Un course handicap con el que se puede repartir golpes: un número finito. Es la defensa ante un dato
 * corrupto (null, NaN); si el de alguno no es usable, nadie recibe golpes. NO detecta "sin índice":
 * en ronda libre ese jugador trae un CH finito calculado con índice 0, y la señal canónica es
 * `sinIndice` de `courseHandicapsDeRonda`. En Timba libre quien llama pasa `null` en ese caso; match play
 * conserva la regla vigente (sin índice juega con índice 0).
 */
export function esHandicapUsable(courseHandicap: number | null | undefined): courseHandicap is number {
  return typeof courseHandicap === 'number' && Number.isFinite(courseHandicap)
}

/**
 * "A la diferencia del más bajo" para N jugadores: el de menor course handicap juega con 0 y
 * cada uno recibe `CH − CH mínimo`. Con 2 jugadores es la diferencia de match play (6.2a);
 * Timba libre la usa con 3 y 4.
 */
export function golpesALaDiferenciaDelMasBajo(courseHandicaps: readonly number[]): number[] {
  if (courseHandicaps.length === 0) return []
  if (!courseHandicaps.every(ch => esHandicapUsable(ch))) return courseHandicaps.map(() => 0)
  const minimo = Math.min(...courseHandicaps)
  return courseHandicaps.map(ch => ch - minimo)
}

/**
 * Calcula strokes que recibe un jugador en un hoyo específico,
 * basado en su DIFERENCIA de handicap (no su handicap completo).
 *
 * En match play, solo se usa la diferencia entre jugadores.
 * Los strokes se asignan por stroke index: SI 1 recibe primero.
 *
 * `roundHoles` = hoyos del match (9 o 18). En 9 hoyos la diferencia es de course
 * handicaps de 9 hoyos y se reparte sobre esos 9: con 10 de diferencia hay un golpe
 * por hoyo y un segundo en el SI 1. Repartirla sobre 18 perdía todo golpe sobre 9.
 */
export function strokesMatchPlayEnHoyo(
  diferenciaHandicap: number,
  strokeIndex: number,
  roundHoles: number = 18,
): number {
  return strokesRecibidosEnHoyo(diferenciaHandicap, strokeIndex, roundHoles)
}

// ─── Score neto de un hoyo en match play ───

function netoMatchPlay(
  gross: number,
  diferenciaHandicap: number,
  strokeIndex: number,
  roundHoles: number,
): number {
  return gross - strokesMatchPlayEnHoyo(diferenciaHandicap, strokeIndex, roundHoles)
}

// ─── Resultado de un hoyo ───

function resultadoHoyo(netoA: number, netoB: number): HoleResult {
  if (netoA < netoB) return 'won_a'
  if (netoB < netoA) return 'won_b'
  return 'halved'
}

// ─── Display del estado del match ───

function displayMatchState(state: number, nombres?: MatchPlayNames): string {
  if (state === 0) return 'AS' // All Square
  const abs = Math.abs(state)
  const quien = state > 0
    ? (nombres?.nombreA?.split(' ')[0] ?? 'A')
    : (nombres?.nombreB?.split(' ')[0] ?? 'B')
  return `${abs} UP ${quien}`
}

/**
 * Genera el texto de resultado final del match.
 *
 * - Match terminado temprano: "3&2" (3 arriba con 2 por jugar)
 * - Ganado en el último hoyo: "1 UP"
 * - Empate: "All Square"
 * - En curso: "2 UP A con 5 por jugar"
 */
function displayResultado(
  state: number,
  holesRemaining: number,
  isFinished: boolean,
  totalHoles: number,
  holesPlayed: number,
  nombres?: MatchPlayNames
): string {
  // Match en curso (no todos los hoyos jugados y no terminó temprano)
  if (!isFinished && holesPlayed < totalHoles) {
    if (state === 0) return 'All Square'
    const abs = Math.abs(state)
    const quien = state > 0
      ? (nombres?.nombreA?.split(' ')[0] ?? 'A')
      : (nombres?.nombreB?.split(' ')[0] ?? 'B')
    return `${abs} UP ${quien} con ${holesRemaining} por jugar`
  }

  // All Square al final
  if (state === 0) return 'All Square'

  // Ganado en el último hoyo
  if (holesRemaining === 0) {
    const abs = Math.abs(state)
    return `${abs} UP`
  }

  // Terminado temprano: "X&Y"
  const abs = Math.abs(state)
  return `${abs}&${holesRemaining}`
}

// ─── Motor principal ───

/** Valor especial: hoyo concedido */
export const CONCEDE = -1

/**
 * Deshacer un hoyo dado: marca que viaja en el delta de `upsert_ronda_libre_scores` (y en la cola de pendientes del
 * teléfono) para BORRAR el CONCEDE de ese hoyo. Nunca se guarda en `scores`: la RPC quita la clave solo si su valor
 * es CONCEDE (20261203100000); unos golpes anotados no se borran nunca. Espejo en esa migración.
 */
export const QUITAR_CONCESION = 'sin_conceder' as const
export type QuitarConcesion = typeof QUITAR_CONCESION

/**
 * Calcula el estado completo de un match play neto.
 *
 * @param scoresA - Scores gross del jugador A: Record<"1"|"2"|..., number>
 * @param scoresB - Scores gross del jugador B: Record<"1"|"2"|..., number>
 * @param holes - Datos de los hoyos del recorrido (par, stroke_index)
 * @param config - Handicaps de cancha y total de hoyos
 * @returns Estado completo del match
 */
export function calcularMatchPlay(
  scoresA: Record<string, number>,
  scoresB: Record<string, number>,
  holes: Array<{ numero: number; par: number; stroke_index: number }>,
  config: MatchPlayConfig,
  nombres?: MatchPlayNames
): MatchResult {
  const { courseHandicapA, courseHandicapB, totalHoles, modo = 'neto', hoyos } = config
  // En modo gross, no se aplica handicap — todos juegan con sus scores brutos
  const [diffA, diffB] = modo === 'gross'
    ? [0, 0]
    : calcularDiferenciaHandicap(courseHandicapA, courseHandicapB)

  const porNumero = new Map(holes.map(h => [h.numero, h]))
  const sortedHoles = hoyos
    ? hoyos.map(n => porNumero.get(n)).filter((h): h is (typeof holes)[number] => h != null)
    : [...holes]
      .sort((a, b) => a.numero - b.numero)
      .slice(0, totalHoles)

  let matchState = 0
  let holesPlayed = 0
  let holesWonA = 0
  let holesWonB = 0
  let holesHalved = 0
  let isFinished = false
  let finishedAtHole = totalHoles

  // SI normalizado (permutación 1..N) para ALOCAR golpes de match play (SI 1 = más
  // difícil recibe primero). Idempotente si el SI ya es válido. El strokeIndex que se
  // MUESTRA en el detalle del hoyo se mantiene crudo (data de catálogo).
  const siAlloc = normalizedStrokeIndexByHole(sortedHoles, totalHoles, hoyos)

  const holeDetails: MatchHoleDetail[] = sortedHoles.map((hole) => {
    const keyStr = String(hole.numero)
    const rawA = scoresA[keyStr]
    const rawB = scoresB[keyStr]

    const hasScoreA = rawA !== undefined && rawA !== null && rawA > 0
    const hasScoreB = rawB !== undefined && rawB !== null && rawB > 0
    const concededA = rawA === CONCEDE
    const concededB = rawB === CONCEDE

    // Si el match ya terminó, los hoyos restantes no se juegan
    if (isFinished) {
      return {
        numero: hole.numero,
        par: hole.par,
        strokeIndex: hole.stroke_index,
        grossA: hasScoreA ? rawA : null,
        grossB: hasScoreB ? rawB : null,
        strokesA: strokesMatchPlayEnHoyo(diffA, siAlloc[hole.numero] ?? hole.stroke_index, totalHoles),
        strokesB: strokesMatchPlayEnHoyo(diffB, siAlloc[hole.numero] ?? hole.stroke_index, totalHoles),
        netoA: null,
        netoB: null,
        result: 'not_played' as HoleResult,
        matchState,
        afterMatchEnd: true,
      }
    }

    const strkA = strokesMatchPlayEnHoyo(diffA, siAlloc[hole.numero] ?? hole.stroke_index, totalHoles)
    const strkB = strokesMatchPlayEnHoyo(diffB, siAlloc[hole.numero] ?? hole.stroke_index, totalHoles)

    // Los dos marcaron el hoyo como concedido (alcanzable desde la UI: cada uno anota
    // en su teléfono). No hay a quién dárselo: se trata como empatado, igual desde
    // ambas perspectivas. Si no, el primero en evaluarse "ganaba" y en el historial
    // de cada jugador quedaba como perdido para los dos.
    if (concededA && concededB) {
      holesPlayed++
      holesHalved++
      const holesRemaining = totalHoles - holesPlayed
      if (Math.abs(matchState) > holesRemaining) {
        isFinished = true
        finishedAtHole = hole.numero
      }
      return {
        numero: hole.numero, par: hole.par, strokeIndex: hole.stroke_index,
        grossA: null, grossB: null,
        strokesA: strkA, strokesB: strkB, netoA: null, netoB: null,
        result: 'halved' as HoleResult, matchState, afterMatchEnd: false,
      }
    }

    // Concesiones — R&A 3.2c: cuando un hoyo se concede, ningún score se registra
    if (concededA) {
      // A concede el hoyo → B gana, pero ambos scores quedan null
      holesPlayed++
      holesWonB++
      matchState--
      const holesRemaining = totalHoles - holesPlayed
      if (Math.abs(matchState) > holesRemaining) {
        isFinished = true
        finishedAtHole = hole.numero
      }
      return {
        numero: hole.numero, par: hole.par, strokeIndex: hole.stroke_index,
        grossA: null, grossB: null,
        strokesA: strkA, strokesB: strkB, netoA: null, netoB: null,
        result: 'conceded_a' as HoleResult, matchState, afterMatchEnd: false,
      }
    }
    if (concededB) {
      // B concede el hoyo → A gana, pero ambos scores quedan null
      holesPlayed++
      holesWonA++
      matchState++
      const holesRemaining = totalHoles - holesPlayed
      if (Math.abs(matchState) > holesRemaining) {
        isFinished = true
        finishedAtHole = hole.numero
      }
      return {
        numero: hole.numero, par: hole.par, strokeIndex: hole.stroke_index,
        grossA: null, grossB: null,
        strokesA: strkA, strokesB: strkB, netoA: null, netoB: null,
        result: 'conceded_b' as HoleResult, matchState, afterMatchEnd: false,
      }
    }

    // Sin scores aún → hoyo pendiente
    if (!hasScoreA || !hasScoreB) {
      return {
        numero: hole.numero, par: hole.par, strokeIndex: hole.stroke_index,
        grossA: hasScoreA ? rawA : null, grossB: hasScoreB ? rawB : null,
        strokesA: strkA, strokesB: strkB,
        netoA: hasScoreA ? rawA - strkA : null,
        netoB: hasScoreB ? rawB - strkB : null,
        result: 'not_played' as HoleResult, matchState, afterMatchEnd: false,
      }
    }

    // Ambos tienen score → calcular resultado.
    // Repartir los golpes con el MISMO SI normalizado que muestra el detalle del hoyo
    // (siAlloc), no el stroke_index crudo del catálogo: en 9 hoyos sobre cancha de 18 el
    // crudo no es permutación 1..9 y la decisión divergía del display. Un concepto, una fuente.
    const netA = netoMatchPlay(rawA, diffA, siAlloc[hole.numero] ?? hole.stroke_index, totalHoles)
    const netB = netoMatchPlay(rawB, diffB, siAlloc[hole.numero] ?? hole.stroke_index, totalHoles)
    const result = resultadoHoyo(netA, netB)

    holesPlayed++
    if (result === 'won_a') { holesWonA++; matchState++ }
    else if (result === 'won_b') { holesWonB++; matchState-- }
    else { holesHalved++ }

    // Verificar si el match termina
    const holesRemaining = totalHoles - holesPlayed
    if (Math.abs(matchState) > holesRemaining) {
      isFinished = true
      finishedAtHole = hole.numero
    }

    return {
      numero: hole.numero, par: hole.par, strokeIndex: hole.stroke_index,
      grossA: rawA, grossB: rawB,
      strokesA: strkA, strokesB: strkB,
      netoA: netA, netoB: netB,
      result, matchState, afterMatchEnd: false,
    }
  })

  // Si se jugaron todos los hoyos, el match está terminado
  if (holesPlayed === totalHoles) {
    isFinished = true
  }

  const holesRemaining = totalHoles - holesPlayed
  const winner = isFinished
    ? (matchState > 0 ? 'a' : matchState < 0 ? 'b' : null)
    : null

  // Dormie: líder arriba por EXACTAMENTE los hoyos restantes (match no terminado)
  const dormie: 'a' | 'b' | null = (!isFinished && holesRemaining > 0 && Math.abs(matchState) === holesRemaining)
    ? (matchState > 0 ? 'a' : 'b')
    : null

  return {
    holes: holeDetails,
    holesPlayed,
    holesRemaining,
    state: matchState,
    isFinished,
    winner,
    display: displayResultado(matchState, holesRemaining, isFinished, totalHoles, holesPlayed, nombres),
    holesWonA,
    holesWonB,
    holesHalved,
    dormie,
  }
}

// ─── Entrada y salida del motor ───

/**
 * Golpes de una tarjeta tal como entran a `calcularMatchPlay`: scores ≥ 1 y los
 * hoyos concedidos (CONCEDE). FUENTE ÚNICA: las tres vistas que calculan el match
 * filtraban `v > 0` cada una por su lado y así descartaban los CONCEDE — el
 * marcador en vivo mostraba "Pendiente" un hoyo concedido mientras el resultado
 * guardado sí lo contaba.
 */
export function scoresParaMatch(
  scores: Record<string | number, number | null | undefined> | null | undefined,
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(scores ?? {})) {
    if (typeof v === 'number' && Number.isFinite(v) && (v >= 1 || v === CONCEDE)) out[String(k)] = v
  }
  return out
}

/** Hoyos que no se jugaron porque el match ya estaba decidido (4&3 → los 3 últimos). */
export function hoyosNoJugadosDelMatch(result: MatchResult): number[] {
  return result.holes.filter(h => h.afterMatchEnd).map(h => h.numero)
}

/**
 * Hoyos que un jugador NO terminó sin haber concedido: los que su rival le
 * concedió y los que no se jugaron porque el match ya estaba decidido. Al cerrar
 * la ronda no se rellenan con par (no se jugaron): el historial los estima con
 * par neto (`ajustarTarjetaParaHistorial`).
 */
export function hoyosSinTerminarDelMatch(result: MatchResult, perspectiva: 'a' | 'b'): number[] {
  const concedidoPorRival: HoleResult = perspectiva === 'a' ? 'conceded_b' : 'conceded_a'
  return result.holes.filter(h => h.afterMatchEnd || h.result === concedidoPorRival).map(h => h.numero)
}

/**
 * Resultado del match desde la perspectiva de UN jugador, para su historial:
 * "Ganó 3&2" / "Perdió 1 UP" / "Empate". `display` ("3&2") no dice quién ganó y
 * el perdedor guardaba lo mismo que el ganador. Un match que no llegó a decidirse
 * (se dejó de anotar) queda "Sin terminar (2 UP)" / "(2 DN)" / "(AS)".
 */
export function resultadoDesdePerspectiva(result: MatchResult, perspectiva: 'a' | 'b'): string {
  if (!result.isFinished) return `Sin terminar (${displayDesdeJugador(result.state, perspectiva)})`
  if (result.winner == null) return 'Empate'
  return `${result.winner === perspectiva ? 'Ganó' : 'Perdió'} ${result.display}`
}

// ─── Utilidades para UI ───

/**
 * Texto corto para mostrar el estado del match desde la perspectiva de un jugador.
 * Ej: "2 UP", "1 DOWN", "AS"
 */
export function displayDesdeJugador(
  state: number,
  perspectiva: 'a' | 'b'
): string {
  const adjusted = perspectiva === 'a' ? state : -state
  if (adjusted === 0) return 'AS'
  if (adjusted > 0) return `${adjusted} UP`
  return `${Math.abs(adjusted)} DN`
}

/**
 * Color semántico para el resultado de un hoyo.
 */
export function colorResultadoHoyo(
  result: HoleResult,
  perspectiva: 'a' | 'b'
): 'green' | 'red' | 'gray' | 'neutral' {
  if (result === 'halved') return 'gray'
  if (result === 'not_played') return 'neutral'
  if (perspectiva === 'a') {
    return (result === 'won_a' || result === 'conceded_b') ? 'green' : 'red'
  }
  return (result === 'won_b' || result === 'conceded_a') ? 'green' : 'red'
}

/**
 * Texto descriptivo del resultado de un hoyo para leaderboard/historial.
 */
export function labelResultadoHoyo(result: HoleResult): string {
  switch (result) {
    case 'won_a': return 'Ganó A'
    case 'won_b': return 'Ganó B'
    case 'halved': return 'Empate'
    case 'conceded_a': return 'Concedido por A'
    case 'conceded_b': return 'Concedido por B'
    case 'not_played': return '—'
  }
}

// ─── Nassau ───

export interface NassauResult {
  front: MatchResult
  back: MatchResult
  overall: MatchResult
}

/**
 * Calcula Nassau: tres matches en uno.
 * - Front 9 (hoyos 1-9)
 * - Back 9 (hoyos 10-18)
 * - Overall (18 hoyos)
 *
 * Cada sub-match se calcula independientemente.
 * Requiere recorrido de 18 hoyos.
 *
 * ⚠️ NO APTO PARA NETO todavía (sin llamadores en producción, 29-nov-2026): front y back reciben la
 * diferencia de hándicap de 18 hoyos con `totalHoles: 9`, así que cada nueve reparte la diferencia
 * COMPLETA (CH 10/20 → 10 golpes por nueve, 20 en la ronda contra 10 del overall). Lo correcto es
 * repartir cada nueve con el SI de 18 (≈ la mitad por nueve). Corregirlo antes de conectarlo a una UI.
 */
export function calcularNassau(
  scoresA: Record<string, number>,
  scoresB: Record<string, number>,
  holes: Array<{ numero: number; par: number; stroke_index: number }>,
  config: MatchPlayConfig,
  nombres?: MatchPlayNames
): NassauResult | null {
  // Nassau requiere 18 hoyos (front 9 + back 9)
  const frontHoles = holes.filter((h) => h.numero <= 9)
  const backHoles = holes.filter((h) => h.numero > 9)

  if (frontHoles.length === 0 || backHoles.length === 0) {
    return null
  }

  const front = calcularMatchPlay(scoresA, scoresB, frontHoles, {
    ...config,
    totalHoles: frontHoles.length,
  }, nombres)

  const back = calcularMatchPlay(scoresA, scoresB, backHoles, {
    ...config,
    totalHoles: backHoles.length,
  }, nombres)

  const overall = calcularMatchPlay(scoresA, scoresB, holes, config, nombres)

  return { front, back, overall }
}
