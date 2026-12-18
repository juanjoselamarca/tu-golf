// src/lib/draft/modos-de-match-play.ts
//
// Qué modos de Match Play ofrece hoy «Nuevo torneo». Decisión de Juanjo (18-dic): las llaves (eliminación directa,
// todos contra todos) se construyen de verdad en PRs posteriores, y mientras tanto quedan apagadas acá, en un solo
// lugar. Hoy `bracket_mode` no se guarda en `tournaments` y el en vivo pinta cualquier match play como copa o matches
// sueltos (`componenteDelLeaderboard`). Con esto apagado, el paso 3 no las ofrece (`pasos/variantes.ts`), la vista
// previa simula uno contra uno y lo que proponga el asistente se lleva a uno contra uno.

import type { MatchPlayConfig } from './types'

export type ModoDeMatchPlay = MatchPlayConfig['bracket_mode']

/** Se enciende en el PR que construye las llaves (se guardan en el torneo y el en vivo las juega). */
export const LLAVES_DE_MATCH_PLAY_VISIBLES = false

/** El modo con que parte un Match Play: el que el torneo juega hoy. */
export const MODO_DE_MATCH_PLAY_POR_DEFECTO: ModoDeMatchPlay = 'one_vs_one'

/** El modo que de verdad se usa: con las llaves apagadas, todo Match Play es uno contra uno. */
export function modoDeMatchPlayEfectivo(modo: ModoDeMatchPlay | null | undefined): ModoDeMatchPlay {
  if (!modo) return MODO_DE_MATCH_PLAY_POR_DEFECTO
  return LLAVES_DE_MATCH_PLAY_VISIBLES ? modo : MODO_DE_MATCH_PLAY_POR_DEFECTO
}
