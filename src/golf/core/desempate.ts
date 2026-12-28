// src/golf/core/desempate.ts
//
// Qué pasa cuando dos terminan con el mismo resultado (decisión de producto, 28-dic-2026): quedan EMPATADOS (T1, misma
// posición) salvo que el organizador haya elegido desempatar por los últimos hoyos (`countback.ts`). Qué eligió cada
// torneo lo dice `desempateDelTorneo` (`src/golf/torneo/desempate-del-torneo.ts`).

export const DESEMPATES = ['empate', 'ultimos_hoyos'] as const
export type Desempate = (typeof DESEMPATES)[number]

/**
 * Una ronda libre no tiene la opción: sus tablas ordenan las filas con el countback, y el lugar que muestran lo da el
 * mismo score compartido. Con nombre para que se vea que es una decisión y no un olvido.
 */
export const DESEMPATE_DE_RONDA_LIBRE = 'ultimos_hoyos' as const satisfies Desempate

/** Orden estable entre quienes quedan empatados: por nombre y, si se llaman igual, por id. */
export function compararEmpatados(a: { nombre: string; id: string }, b: { nombre: string; id: string }): number {
  return a.nombre.localeCompare(b.nombre, 'es') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}
