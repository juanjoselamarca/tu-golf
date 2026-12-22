/**
 * src/golf/stats/gwi-porcentaje.ts
 *
 * Cómo se muestra una probabilidad de ganar (GWI) de los leaderboards en vivo (copa Ryder y Padre-Hijo, diseño
 * cerrado por Juanjo el 10-dic-2026, `gen-borrador.mjs` → `pct`). FUENTE ÚNICA del redondeo del GWI de leaderboard:
 *
 * - Decidido (la copa ya tiene dueño): el valor tal cual, redondeado (100 y 0).
 * - Sin ninguna forma de ganar: 0 %.
 * - Con alguna: entre 1 % y 99 % (nunca «0 %» a quien todavía puede ganar ni «100 %» a quien todavía puede perder).
 */
export function porcentajeDelGwi(probabilidad: number, decidido = false): number {
  if (!Number.isFinite(probabilidad)) return 0
  if (decidido) return Math.round(Math.min(1, Math.max(0, probabilidad)) * 100)
  if (probabilidad <= 0) return 0
  return Math.min(99, Math.max(1, Math.round(probabilidad * 100)))
}
