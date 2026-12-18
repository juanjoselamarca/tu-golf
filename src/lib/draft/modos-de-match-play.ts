// src/lib/draft/modos-de-match-play.ts
//
// Qué modos de Match Play ofrece hoy «Nuevo torneo». Las llaves (eliminación directa, todos contra todos) se apagan
// acá, en un solo lugar, hasta que el torneo las juegue de verdad (Juanjo, 18-dic: se construyen en PRs posteriores):
// hoy `bracket_mode` no se guarda en `tournaments` y el en vivo pinta cualquier match play como copa o matches
// sueltos (`componenteDelLeaderboard`). Con esto apagado, el paso 3 no las ofrece (`pasos/variantes.ts`), la vista
// previa simula uno contra uno y lo que proponga el asistente se lleva a uno contra uno.

import type { MatchPlayConfig } from './types'

export type ModoDeMatchPlay = MatchPlayConfig['bracket_mode']

/** Encender cuando las llaves se guarden y se jueguen en el torneo. */
export const LLAVES_DE_MATCH_PLAY_VISIBLES = false

/** El modo con que parte un Match Play: el que el torneo juega hoy. */
export const MODO_DE_MATCH_PLAY_POR_DEFECTO: ModoDeMatchPlay = 'one_vs_one'

/** El modo que de verdad se usa: con las llaves apagadas, todo Match Play es uno contra uno. */
export function modoDeMatchPlayEfectivo(modo: ModoDeMatchPlay | null | undefined): ModoDeMatchPlay {
  if (!modo) return MODO_DE_MATCH_PLAY_POR_DEFECTO
  return LLAVES_DE_MATCH_PLAY_VISIBLES ? modo : MODO_DE_MATCH_PLAY_POR_DEFECTO
}
