/**
 * «HCP a mano» vale solo para esa ronda (decisión de Juanjo, 30-dic-2026).
 *
 * La fila de un jugador al que se le escribió el HCP juega con el índice que da ese HCP (`handicap`), pero ese índice
 * no es suyo: fuera de esa ronda (repetirla, sugerirlo en otra, el tope WHS de su historial) cuenta su índice propio.
 * FUENTE ÚNICA de esa regla. Migración: 20261230120000_ronda_libre_jugadores_hcp_a_mano.sql.
 */

export interface FilaConHcpAMano {
  /** Índice con que juega la ronda. */
  handicap: number | string | null
  /** HCP escrito a mano. `null` o ausente (base sin la migración) = juega con su índice. */
  hcp_a_mano?: number | string | null
  /** Con `hcp_a_mano`: el índice propio del jugador (`null` = no tenía). */
  indice_propio?: number | string | null
}

const numero = (v: number | string | null | undefined): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** El índice del jugador fuera de esta ronda: el propio si se le escribió el HCP; si no, el de la fila. */
export function indiceFueraDeLaRonda(fila: FilaConHcpAMano): number | null {
  return numero(fila.hcp_a_mano) != null ? numero(fila.indice_propio) : numero(fila.handicap)
}
