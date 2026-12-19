/**
 * Stableford — helper centralizado R&A Rule 32.
 *
 * Fuente de verdad para el cálculo de puntos Stableford en toda la app.
 * No reimplementar la tabla en otras partes del código: importar de aquí.
 */

import { hoyosDesdeElUno } from './hoyos-jugados'

/**
 * Puntos por resultado del hoyo (neto − par). La forma es la de la tabla del borrador
 * (`StablefordConfig.points_table`) y la de `tournaments.stableford_points`.
 */
export interface TablaStableford {
  readonly albatross_or_better: number
  readonly eagle: number
  readonly birdie: number
  readonly par: number
  readonly bogey: number
  readonly double_or_worse: number
}

/**
 * La tabla oficial (R&A Rule 32.1). Es la que juega todo torneo sin tabla propia, la ronda libre, los formatos de
 * equipo y los índices de rendimiento (GWI).
 */
export const TABLA_STABLEFORD_OFICIAL = {
  albatross_or_better: 5,
  eagle: 4,
  birdie: 3,
  par: 2,
  bogey: 1,
  double_or_worse: 0,
} as const satisfies TablaStableford

/** Los escalones de peor a mejor resultado: una tabla válida da estrictamente más puntos en cada uno. */
const ESCALONES_STABLEFORD = ['double_or_worse', 'bogey', 'par', 'birdie', 'eagle', 'albatross_or_better'] as const

/**
 * Rango de puntos por resultado: admite negativos (el Stableford modificado resta en el bogey y el doble). El mismo del CHECK de `tournaments.stableford_points` (20261219120000). */
export const PUNTOS_STABLEFORD_MIN = -99
export const PUNTOS_STABLEFORD_MAX = 99

/**
 * ¿Es una tabla que se puede jugar? Las 6 claves, enteros de −99 a 99, y cada resultado mejor vale MÁS que el anterior.
 * FUENTE ÚNICA de la regla: la usan el validador del borrador, la lectura de la columna y (en SQL) su CHECK.
 */
export function esTablaStablefordValida(x: unknown): x is TablaStableford {
  if (x == null || typeof x !== 'object' || Array.isArray(x)) return false
  const t = x as Record<string, unknown>
  const valores = ESCALONES_STABLEFORD.map((k) => t[k])
  if (!valores.every((v) => typeof v === 'number' && Number.isInteger(v)
    && v >= PUNTOS_STABLEFORD_MIN && v <= PUNTOS_STABLEFORD_MAX)) return false
  return (valores as number[]).every((v, i, arr) => i === 0 || v > arr[i - 1])
}

/** ¿Es la tabla oficial? Sin tabla, sí: el motor puntúa con la oficial. */
export function sonPuntosOficiales(tabla: Partial<TablaStableford> | null | undefined): boolean {
  if (!tabla) return true
  return ESCALONES_STABLEFORD.every((k) => tabla[k] === TABLA_STABLEFORD_OFICIAL[k])
}

/**
 * FUENTE ÚNICA de «cuántos puntos vale este resultado». `diff` = neto − par. Sin tabla, la oficial.
 */
export function puntosDeLaTabla(diff: number, tabla: TablaStableford = TABLA_STABLEFORD_OFICIAL): number {
  if (diff <= -3) return tabla.albatross_or_better
  if (diff === -2) return tabla.eagle
  if (diff === -1) return tabla.birdie
  if (diff === 0) return tabla.par
  if (diff === 1) return tabla.bogey
  return tabla.double_or_worse
}

/**
 * Puntos Stableford por un hoyo desde el NETO. Sin tabla, R&A Rule 32.1.
 *
 * @param scoreNeto golpes netos (después de aplicar ventaja de handicap)
 * @param par par del hoyo
 * @param tabla la del torneo (`tablaStablefordDelTorneo`); sin ella, la oficial
 */
export function puntosStablefordHoyo(scoreNeto: number, par: number, tabla?: TablaStableford): number {
  return puntosDeLaTabla(scoreNeto - par, tabla)
}

export interface StablefordInput {
  scores: Record<string, number> | Record<number, number>
  roundHoles: number
  parMap: Record<number, number>
  courseHandicap: number
  strokeIndexMap: Record<number, number>
  /** Hoyos jugados (`hoyosDeLaRonda`). Default 1..roundHoles. */
  hoyos?: readonly number[]
  /** La tabla del torneo (`tablaStablefordDelTorneo`). Default la oficial. */
  tabla?: TablaStableford
}

export interface StablefordResult {
  puntosTotales: number
  puntosPorHoyo: Record<number, number>
  holesPlayed: number
  parTotalRonda: number
  eagles: number
  birdies: number
  pares: number
  bogeys: number
  dobleOpeor: number
}

/**
 * Calcula puntos Stableford de una ronda completa respetando roundHoles.
 * NUNCA asume 18 hoyos.
 */
export function calcularStableford(input: StablefordInput): StablefordResult {
  const { scores, roundHoles, parMap, courseHandicap, strokeIndexMap } = input
  const hoyos = input.hoyos ?? hoyosDesdeElUno(roundHoles)
  let puntosTotales = 0
  let holesPlayed = 0
  let parTotalRonda = 0
  let eagles = 0
  let birdies = 0
  let pares = 0
  let bogeys = 0
  let dobleOpeor = 0
  const puntosPorHoyo: Record<number, number> = {}

  for (const h of hoyos) {
    const par = parMap[h] ?? 4
    parTotalRonda += par

    const scoreRaw =
      (scores as Record<string, number>)[String(h)] ??
      (scores as Record<number, number>)[h]
    if (scoreRaw == null) continue

    holesPlayed++
    const si = strokeIndexMap[h] ?? h
    const ventaja = strokesRecibidosEnHoyo(courseHandicap, si, roundHoles)
    const neto = scoreRaw - ventaja
    const puntos = puntosStablefordHoyo(neto, par, input.tabla)

    puntosPorHoyo[h] = puntos
    puntosTotales += puntos

    const diff = neto - par
    if (diff <= -2) eagles++
    else if (diff === -1) birdies++
    else if (diff === 0) pares++
    else if (diff === 1) bogeys++
    else dobleOpeor++
  }

  return {
    puntosTotales,
    puntosPorHoyo,
    holesPlayed,
    parTotalRonda,
    eagles,
    birdies,
    pares,
    bogeys,
    dobleOpeor,
  }
}

/**
 * Strokes que recibe un jugador en un hoyo según R&A.
 * - Si courseHandicap >= roundHoles: recibe 1 golpe en todos, más 1 extra en los SI más bajos
 * - Si courseHandicap < roundHoles: recibe 1 solo en los SI 1..courseHandicap
 *
 * CONTRATO (no cambia comportamiento; documentado en PR-C de hándicap de equipos):
 * - `courseHandicap` es un ENTERO ya redondeado por el caller con
 *   `redondearHandicapWHS` (WHS 6.2a: un solo redondeo, al final del cálculo del
 *   handicap de juego o de equipo). Esta función NO redondea: con un decimal
 *   positivo reparte como si fuera el entero de abajo (5,6 → 5 golpes, WHS daría
 *   6) y con uno negativo usa `Math.round` de JS (−1,5 → −1). Pasarle un valor
 *   sin redondear es un bug del caller, no un caso que esta función resuelva.
 * - Está en la escala de `roundHoles`: en una vuelta de 9 hoyos llega el
 *   handicap de 9 (el de juego del equipo, `handicap_equipo_juego`, o
 *   `courseHandicapParaHoyos` sobre el completo en filas viejas), nunca el de 18.
 * - `strokeIndex` es una permutación 1..roundHoles (normalizada por el caller).
 * - Reparte hasta tres vueltas (hasta 3 × roundHoles golpes); más no se modela.
 */
export function strokesRecibidosEnHoyo(
  courseHandicap: number,
  strokeIndex: number,
  roundHoles: number = 18,
): number {
  if (courseHandicap < 0) {
    const hcpAbs = Math.abs(Math.round(courseHandicap))
    // WHS Appendix E: el jugador plus DEVUELVE golpes al campo empezando por el
    // hoyo MÁS FÁCIL (stroke index más alto), no el más difícil. Un +2 en 18
    // hoyos devuelve en SI 18 y 17; en 9 hoyos, en SI 9 y 8.
    return strokeIndex >= roundHoles - hcpAbs + 1 ? -1 : 0
  }
  if (courseHandicap <= 0) return 0
  const maxSI = roundHoles
  const primeraVuelta = strokeIndex <= Math.min(courseHandicap, maxSI) ? 1 : 0
  if (courseHandicap <= maxSI) return primeraVuelta
  const restante2 = courseHandicap - maxSI
  const segundaVuelta = strokeIndex <= Math.min(restante2, maxSI) ? 1 : 0
  if (courseHandicap <= maxSI * 2) return primeraVuelta + segundaVuelta
  const restante3 = courseHandicap - maxSI * 2
  const terceraVuelta = strokeIndex <= restante3 ? 1 : 0
  return primeraVuelta + segundaVuelta + terceraVuelta
}
