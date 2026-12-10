/**
 * El orden de los jugadores dentro de un match de copa: el equipo 1 (lado A) siempre primero, después el B y al final
 * los sin equipo; dentro de cada uno, el orden en que vinieron. Así el mismo equipo va en la misma posición en todos
 * los matches (inbox Juanjo 10-dic e9ac46ab: «el orden de cada jugador de cada team es desordenado»). Fuente única
 * para la pestaña Grupos y la pestaña En juego del panel.
 */
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'

const RANGO: Record<LadoDeCopa, number> = { A: 0, B: 1 }

export function ordenarPorEquipo<T>(items: readonly T[], ladoDe: (item: T) => LadoDeCopa | null): T[] {
  const rango = (item: T) => {
    const lado = ladoDe(item)
    return lado ? RANGO[lado] : 2
  }
  // `sort` es estable (ES2019): dentro de un mismo equipo queda el orden de llegada.
  return [...items].sort((x, y) => rango(x) - rango(y))
}
