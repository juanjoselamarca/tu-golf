import { isMatchPlayFormat } from '@/golf/formats'

/** Jugadores de un grupo de match play: un match es exactamente un par. */
export const JUGADORES_POR_MATCH = 2

/**
 * FUENTE ÚNICA de «los dos del match»: las filas de la tarjeta si son EXACTAMENTE un par; si no, null (no hay
 * match: la tarjeta de un grupo que no es un par se arma stroke play, `formatoDeLaTarjetaDelGrupo`).
 * La usan el motor (`matchDeLaRonda`) y la tabla de SI (`canchaDeLaTablaDeSi`), así nunca discrepan.
 *
 * Un WD NO se excluye: en match play retirarse es conceder el match (Regla 3.2 / 6.1), el rival gana y la
 * tabla de SI con que se repartieron los golpes no cambia. Tampoco puede haber "WD + reemplazo" (3 filas):
 * D10 cuenta las filas con WD (`integrantes`) y la RPC rechaza al tercero; si igual aparecieran, null.
 */
export function parDelMatch<T>(filas: readonly T[]): readonly [T, T] | null {
  return filas.length === JUGADORES_POR_MATCH ? [filas[0], filas[1]] : null
}

/**
 * Formato con el que se arma la tarjeta compartida de un grupo de torneo.
 * Es el del torneo, salvo match play en un grupo que no es exactamente un par
 * (dos matches por salida, o un jugador suelto): el scorer de match play solo
 * enfrenta a los dos primeros, así que ese grupo anota en una tarjeta stroke play plana.
 */
export function formatoDeLaTarjetaDelGrupo(formato: string, jugadoresDelGrupo: number): string {
  if (isMatchPlayFormat(formato) && jugadoresDelGrupo !== JUGADORES_POR_MATCH) return 'stroke_play'
  return formato
}
