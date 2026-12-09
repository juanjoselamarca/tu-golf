/**
 * La tarjeta de una ronda normalizada (score y par por POSICIÓN) en la forma que pide
 * `Scorecard`: hoyos numerados por posición, sin hándicap (se muestra gross) y solo los
 * hoyos con score. Igual que el historial (`RoundCard`): el orden de los hoyos de la
 * ronda guardada es el de la tarjeta.
 */
import type { ScorecardHole } from '@/components/Scorecard'

export function tarjetaParaScorecard(
  tarjeta: readonly (number | null)[],
  pares: readonly (number | null)[],
): { holes: ScorecardHole[]; scores: Record<string, number> } {
  const holes = tarjeta.map((_, i) => ({ numero: i + 1, par: pares[i] ?? null, stroke_index: i + 1 }))
  const scores: Record<string, number> = {}
  tarjeta.forEach((s, i) => {
    if (typeof s === 'number' && s > 0) scores[String(i + 1)] = s
  })
  return { holes, scores }
}
