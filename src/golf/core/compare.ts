/**
 * Comparación de rondas — normaliza 9 vs 18 hoyos usando vsPar.
 * Resuelve el bug donde rondas de 9 hoyos parecían "mejores" por tener gross menor.
 */

import { parPerHoleArray, type ParPerHoleInput } from './holes'

export interface RoundForCompare {
  total_gross: number
  holes_played?: number | null
  par_total?: number | null   // par del recorrido completo (referencia del curso)
  par_played?: number | null  // par REAL de los hoyos con score (autoridad si es parcial)
  scores?: (number | null)[] | null
  vsPar?: number | null
}

/**
 * Calcula score vs par de una ronda.
 *
 * Prioridad de cálculo (regla del golf: vsPar SOLO sobre hoyos jugados):
 *   1. round.vsPar — si viene precalculado (autoridad).
 *   2. round.par_played — si el caller lo provee (real de hoyos jugados).
 *   3. Fallback: round.par_total o estimado por holes_played. Asume ronda
 *      completa; si es parcial y no se pasó par_played, el resultado puede
 *      ser incorrecto.
 *
 * Para rondas parciales, el caller DEBE pasar par_played o vsPar precalculado.
 */
export function vsPar(round: RoundForCompare): number {
  if (round.vsPar != null) return round.vsPar
  if (round.par_played != null) return round.total_gross - round.par_played
  const holes = round.holes_played ?? (round.scores?.length ?? 18)
  const par = round.par_total ?? (holes <= 9 ? 36 : 72)
  return round.total_gross - par
}

/**
 * Calcula el par jugado real de una ronda usando par_per_hole + scores.
 * Suma SOLO los pares de hoyos con score (no null/0). Los pares pasan por
 * `parPerHoleArray` (9 o 18, sin huecos, 3..6): si no validan, o algún hoyo
 * jugado queda sin par, devuelve undefined y el caller sigue su cadena de
 * fuentes. Nunca supone par 4.
 */
export function parPlayedFromRound(
  scores: (number | null)[] | null | undefined,
  parPerHole: ParPerHoleInput | undefined
): number | undefined {
  const pares = parPerHoleArray(parPerHole)
  if (!scores || !pares) return undefined
  let sum = 0; let hasAny = false
  for (let i = 0; i < scores.length; i++) {
    const s = scores[i]
    if (s == null || s === 0) continue
    if (i >= pares.length) return undefined
    sum += pares[i]; hasAny = true
  }
  return hasAny ? sum : undefined
}
