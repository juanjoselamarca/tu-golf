// src/lib/draft/modos-de-match-play.ts
//
// Qué modos de Match Play ofrece hoy «Nuevo torneo». Decisión de Juanjo (18-dic): las llaves (eliminación directa,
// todos contra todos) se construyen de verdad en PRs posteriores, y mientras tanto quedan apagadas acá, en un solo
// lugar. Hoy `bracket_mode` no se guarda en `tournaments` y el en vivo pinta cualquier match play como copa o matches
// sueltos (`componenteDelLeaderboard`). Con esto apagado, el paso 3 no las ofrece (`pasos/variantes.ts`), la vista
// previa simula uno contra uno y lo que proponga el asistente se lleva a uno contra uno.

import type { MatchPlayConfig } from './types'

export type ModoDeMatchPlay = MatchPlayConfig['bracket_mode']

/**
 * Los modos que guarda `tournaments.bracket_mode`. FUENTE ÚNICA del CHECK `tournaments_bracket_mode_check`
 * (lo ata src/__tests__/canary-llave-match-play.test.ts). NULL en la base = uno contra uno de siempre. Todos contra
 * todos no se guarda: su flag sigue apagado.
 */
export const MODOS_DE_MATCH_PLAY_GUARDADOS = ['one_vs_one', 'single_elimination'] as const satisfies readonly ModoDeMatchPlay[]
export type ModoDeMatchPlayGuardado = (typeof MODOS_DE_MATCH_PLAY_GUARDADOS)[number]

/** `tournaments.bracket_mode` leído de la base: uno de los guardados, o null (NULL, columna ausente o un valor ajeno). */
export function modoDeMatchPlayGuardado(valor: unknown): ModoDeMatchPlayGuardado | null {
  return (MODOS_DE_MATCH_PLAY_GUARDADOS as readonly unknown[]).includes(valor) ? (valor as ModoDeMatchPlayGuardado) : null
}

/** Se enciende en el PR que construye las llaves (se guardan en el torneo y el en vivo las juega). */
export const LLAVES_DE_MATCH_PLAY_VISIBLES = false

/** El modo con que parte un Match Play: el que el torneo juega hoy. */
export const MODO_DE_MATCH_PLAY_POR_DEFECTO: ModoDeMatchPlay = 'one_vs_one'

/** El modo que de verdad se usa: con las llaves apagadas, todo Match Play es uno contra uno. */
export function modoDeMatchPlayEfectivo(modo: ModoDeMatchPlay | null | undefined): ModoDeMatchPlay {
  if (!modo) return MODO_DE_MATCH_PLAY_POR_DEFECTO
  return LLAVES_DE_MATCH_PLAY_VISIBLES ? modo : MODO_DE_MATCH_PLAY_POR_DEFECTO
}

/** El modo guardado de una llave de eliminación directa. */
export const MODO_LLAVE: ModoDeMatchPlayGuardado = 'single_elimination'

/** ¿El torneo se juega con llave (`tournaments.bracket_mode`)? NULL o la columna ausente = no. FUENTE ÚNICA. */
export function juegaConLlave(bracketMode: string | null | undefined): boolean {
  return bracketMode === MODO_LLAVE
}
