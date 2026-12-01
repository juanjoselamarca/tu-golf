// src/golf/ronda-libre/hoyo-dado.ts
//
// «Gana el hoyo» (hoyo dado, Regla 3.2b) en el scorer de grupo de un match individual. La representación es la del
// motor y la del scorer individual (`handleConcedeHole`): quien PIERDE el hoyo queda con `CONCEDE` (-1) y quien lo
// gana sin golpes (Regla 3.2c: en un hoyo concedido no se registra score). No se inventa otra.

import { CONCEDE } from '@/golf/formats/match-play'
import { parDelMatch } from './formato-tarjeta-de-grupo'
import { scoreDelHoyo, type ScoresDeTarjeta } from './tarjeta-historica'

type Golpes = Readonly<Record<string, ScoresDeTarjeta | undefined>>

/** Estado de un jugador en el hoyo: lo ganó porque se lo dieron, lo dio (perdió), o nada. */
export type EstadoHoyoDado = 'gano' | 'perdio' | 'libre'

function rivalDe(jugadores: ReadonlyArray<{ id: string }>, jugadorId: string): string | null {
  const par = parDelMatch(jugadores)
  if (!par) return null
  if (par[0].id === jugadorId) return par[1].id
  if (par[1].id === jugadorId) return par[0].id
  return null
}

const concedio = (scores: Golpes, id: string, hoyo: number) => scoreDelHoyo(scores[id] ?? {}, hoyo) === CONCEDE

/**
 * ¿`jugadorId` ganó `hoyo` porque el rival se lo dio? El hoyo queda COMPLETO para él sin golpes: «Siguiente» y el
 * cierre no le rellenan par (`jugadoresQueSiguienteRellena`, `hoyosQueNoSeRellenan`). Los dos con CONCEDE (cada uno
 * desde su celular) es empate (el motor), no un hoyo ganado.
 */
export function ganoElHoyoPorConcesion(jugadores: ReadonlyArray<{ id: string }>, scores: Golpes, jugadorId: string, hoyo: number): boolean {
  const rival = rivalDe(jugadores, jugadorId)
  return rival != null && concedio(scores, rival, hoyo) && !concedio(scores, jugadorId, hoyo)
}

export function estadoDelHoyoDado(jugadores: ReadonlyArray<{ id: string }>, scores: Golpes, hoyo: number, jugadorId: string): EstadoHoyoDado {
  if (ganoElHoyoPorConcesion(jugadores, scores, jugadorId, hoyo)) return 'gano'
  const rival = rivalDe(jugadores, jugadorId)
  if (rival != null && ganoElHoyoPorConcesion(jugadores, scores, rival, hoyo)) return 'perdio'
  return 'libre'
}

/**
 * Tocar «Gana el hoyo» de `ganadorId`: el rival queda con CONCEDE (sus golpes de ese hoyo se reemplazan) y los del
 * ganador no se tocan. Si ya lo había ganado así, deshace: el CONCEDE del rival se borra y el hoyo queda vacío. Sin un
 * match de 2, no cambia nada. Devuelve las tarjetas de todos con el cambio aplicado.
 */
export function darElHoyo(
  jugadores: ReadonlyArray<{ id: string }>,
  scores: Golpes,
  hoyo: number,
  ganadorId: string,
): Record<string, Record<number, number>> {
  const todas = { ...scores } as Record<string, Record<number, number>>
  const rival = rivalDe(jugadores, ganadorId)
  if (rival == null) return todas
  const sin = (id: string): Record<number, number> => {
    const copia = { ...(scores[id] ?? {}) } as Record<number | string, number | null | undefined>
    delete copia[hoyo]
    delete copia[String(hoyo)]
    return copia as Record<number, number>
  }
  if (ganoElHoyoPorConcesion(jugadores, scores, ganadorId, hoyo)) return { ...todas, [rival]: sin(rival) }
  todas[rival] = { ...sin(rival), [hoyo]: CONCEDE }
  // Cambio de ganador: el que antes lo había dado deja de tenerlo concedido.
  if (concedio(scores, ganadorId, hoyo)) todas[ganadorId] = sin(ganadorId)
  return todas
}
