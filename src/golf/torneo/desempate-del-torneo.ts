// src/golf/torneo/desempate-del-torneo.ts
//
// FUENTE ÚNICA de «si hay empate, qué hace este torneo» (`tournaments.desempate`): NULL = queda empate;
// 'ultimos_hoyos' = se desempata por countback. Los torneos anteriores a la opción quedaron con 'ultimos_hoyos' en la
// migración, así que ningún resultado publicado cambia.

import { notaDelDesempate } from '../core/countback'
import type { Desempate } from '../core/desempate'
import { hayDesempatados } from '../core/posiciones'
import { modoDeJuego } from '../core/rules'
import { isMatchPlayFormat, resolveFormatoJuego } from '../formats'

/** Lo único que se guarda en `tournaments.desempate` además de NULL (mismo valor que su CHECK). */
export const DESEMPATE_ULTIMOS_HOYOS = 'ultimos_hoyos' as const satisfies Desempate

export interface TorneoConDesempate {
  formato_juego?: string | null
  format?: string | null
  /**
   * `tournaments.desempate`. `undefined` = la base todavía no la tiene… o la consulta la olvidó, y el torneo
   * desempataría sin avisar: por eso los tableros leen el torneo con `*` (lo fija `desempate-en-las-consultas.test.ts`).
   */
  desempate: string | null | undefined
}

/** ¿El formato ofrece la opción? Match Play y sus llaves tienen su propio desempate (hoyos extra, medio punto). */
export function formatoConOpcionDeDesempate(formato: string | null | undefined): boolean {
  return !isMatchPlayFormat(formato)
}

/**
 * `null` = empate. `undefined` (base sin la columna) conserva el desempate de siempre, y Match Play también: la opción
 * no se le ofrece, así que tampoco cambia nada en él.
 */
export function desempateDelTorneo(torneo: TorneoConDesempate | null | undefined): Desempate {
  if (!torneo || !formatoConOpcionDeDesempate(resolveFormatoJuego(torneo))) return 'ultimos_hoyos'
  return desempateElegido(torneo.desempate)
}

/**
 * Lo que dice la columna, sin mirar el formato: con qué parte «Editar torneo». Un Match Play guarda NULL, así que al
 * pasarlo a stroke play la opción parte en «Queda empate», igual que en un torneo nuevo.
 */
export function desempateElegido(columna: string | null | undefined): Desempate {
  return columna === null ? 'empate' : 'ultimos_hoyos'
}

/** Lo que se guarda en la columna: NULL = empate. Sin elegir (borrador viejo) o en Match Play, NULL. */
export function desempateParaGuardar(
  config: { format?: string | null; desempate?: Desempate | null },
): typeof DESEMPATE_ULTIMOS_HOYOS | null {
  if (!formatoConOpcionDeDesempate(config.format)) return null
  return config.desempate === DESEMPATE_ULTIMOS_HOYOS ? DESEMPATE_ULTIMOS_HOYOS : null
}

/**
 * La línea de un tablero individual cuando el countback separó a dos con el mismo resultado; null si no separó a nadie
 * o en Match Play. `modo` es el del ranking a la vista (la vista Gross de un torneo neto desempata en gross).
 */
export function notaDelTablero(a: {
  filas: readonly { claveEmpate?: string | null }[]
  formato: string | null | undefined
  modo: string | null | undefined
  holeCount: number
}): string | null {
  if (!formatoConOpcionDeDesempate(a.formato) || !hayDesempatados(a.filas)) return null
  return notaDelDesempate(a.holeCount, a.formato === 'stableford' ? 'puntos' : modoDeJuego(a.modo))
}
