// src/golf/torneo/desempate-del-torneo.ts
//
// FUENTE ÚNICA de «si hay empate, qué hace este torneo» (`tournaments.desempate`): NULL = queda empate;
// 'ultimos_hoyos' = se desempata por countback. Los torneos anteriores a la opción quedaron con 'ultimos_hoyos' en la
// migración, así que ningún resultado publicado cambia.

import type { Desempate } from '../core/desempate'
import { resolveFormatoJuego } from '../formats'

/** Lo único que se guarda en `tournaments.desempate` además de NULL (mismo valor que su CHECK). */
export const DESEMPATE_ULTIMOS_HOYOS = 'ultimos_hoyos' as const satisfies Desempate

export interface TorneoConDesempate {
  formato_juego?: string | null
  format?: string | null
  /**
   * `tournaments.desempate`. La clave es obligatoria a propósito: una consulta que olvida la columna no compila.
   * `undefined` = la base todavía no la tiene.
   */
  desempate: string | null | undefined
}

/** ¿El formato ofrece la opción? Match Play y sus llaves tienen su propio desempate (hoyos extra, medio punto). */
export function formatoConOpcionDeDesempate(formato: string | null | undefined): boolean {
  return formato !== 'match_play'
}

/**
 * `null` = empate. `undefined` (base sin la columna) conserva el desempate de siempre, y Match Play también: la opción
 * no se le ofrece, así que tampoco cambia nada en él.
 */
export function desempateDelTorneo(torneo: TorneoConDesempate | null | undefined): Desempate {
  if (!torneo || !formatoConOpcionDeDesempate(resolveFormatoJuego(torneo))) return 'ultimos_hoyos'
  return torneo.desempate === null ? 'empate' : 'ultimos_hoyos'
}

/** Lo que se guarda en la columna: NULL = empate. Sin elegir (borrador viejo) o en Match Play, NULL. */
export function desempateParaGuardar(
  config: { format?: string | null; desempate?: Desempate | null },
): typeof DESEMPATE_ULTIMOS_HOYOS | null {
  if (!formatoConOpcionDeDesempate(config.format)) return null
  return config.desempate === DESEMPATE_ULTIMOS_HOYOS ? DESEMPATE_ULTIMOS_HOYOS : null
}
