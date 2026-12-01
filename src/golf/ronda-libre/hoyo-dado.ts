// src/golf/ronda-libre/hoyo-dado.ts
//
// «Gana el hoyo» (hoyo dado, Regla 3.2b) en el scorer de grupo de un match individual. La representación es la del
// motor y la del scorer individual (`handleConcedeHole`): quien PIERDE el hoyo queda con `CONCEDE` (-1) y quien lo
// gana sin golpes (Regla 3.2c: en un hoyo concedido no se registra score). No se inventa otra.
//
// Deshacer (o cambiar de ganador) BORRA un CONCEDE. El delta al servidor se mergea (`scores || delta`) y no puede
// quitar una clave: el borrado viaja como `QUITAR_CONCESION`, que la RPC aplica solo sobre un CONCEDE (20261203100000).

import { CONCEDE, QUITAR_CONCESION, type QuitarConcesion } from '@/golf/formats/match-play'
import { parDelMatch } from './formato-tarjeta-de-grupo'
import { scoreDelHoyo, type ScoresDeTarjeta } from './tarjeta-historica'

type Golpes = Readonly<Record<string, ScoresDeTarjeta | undefined>>

/** Estado de un jugador en el hoyo: lo ganó porque se lo dieron, lo dio (perdió), o nada. */
export type EstadoHoyoDado = 'gano' | 'perdio' | 'libre'

/** Lo que el toque manda al servidor por tarjeta y hoyo: CONCEDE, los golpes que se restauran o el borrado. */
export type ValorDelHoyoDado = number | QuitarConcesion

export interface HoyoDadoAplicado {
  /** Las tarjetas de todos con el cambio aplicado (lo que se pinta y se respalda). */
  scores: Record<string, Record<number, number>>
  /** jugadorId → { hoyo: valor } a enviar. Va a la cola de pendientes tal cual (el borrado incluido). */
  envio: Record<string, Record<number, ValorDelHoyoDado>>
}

export function esQuitarConcesion(v: unknown): v is QuitarConcesion {
  return v === QUITAR_CONCESION
}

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
 * Golpes anotados (≥ 1) que el toque de «Gana el hoyo» de `ganadorId` reemplazaría con CONCEDE: los del rival. Con
 * golpes el toque pide confirmar (anti-toque, como cambiar un valor ya anotado). null: no reemplaza golpes (hoyo vacío,
 * o el toque deshace).
 */
export function golpesQueReemplaza(jugadores: ReadonlyArray<{ id: string }>, scores: Golpes, hoyo: number, ganadorId: string): { jugadorId: string; golpes: number } | null {
  const rival = rivalDe(jugadores, ganadorId)
  if (rival == null || ganoElHoyoPorConcesion(jugadores, scores, ganadorId, hoyo)) return null
  const g = scoreDelHoyo(scores[rival] ?? {}, hoyo)
  return typeof g === 'number' && g >= 1 ? { jugadorId: rival, golpes: g } : null
}

/**
 * Tocar «Gana el hoyo» de `ganadorId`: el rival queda con CONCEDE (sus golpes de ese hoyo se reemplazan) y los del
 * ganador no se tocan. Si ya lo había ganado así, deshace. Cambio de ganador: el que antes lo había dado deja de
 * tenerlo concedido. Quien deja de tener CONCEDE vuelve a sus golpes de antes (`previos`: los que tenía cuando se lo
 * pusieron) o, sin ellos, queda vacío y al servidor viaja `QUITAR_CONCESION`. Sin un match de 2, no cambia nada.
 */
export function darElHoyo(
  jugadores: ReadonlyArray<{ id: string }>,
  scores: Golpes,
  hoyo: number,
  ganadorId: string,
  previos: Readonly<Record<string, number | undefined>> = {},
): HoyoDadoAplicado {
  const todas = { ...scores } as Record<string, Record<number, number>>
  const envio: Record<string, Record<number, ValorDelHoyoDado>> = {}
  const rival = rivalDe(jugadores, ganadorId)
  if (rival == null) return { scores: todas, envio }
  const sin = (id: string): Record<number, number> => {
    const copia = { ...(scores[id] ?? {}) } as Record<number | string, number | null | undefined>
    delete copia[hoyo]
    delete copia[String(hoyo)]
    return copia as Record<number, number>
  }
  const quitarConcesion = (id: string) => {
    const previo = previos[id]
    if (typeof previo === 'number' && previo >= 1) {
      todas[id] = { ...sin(id), [hoyo]: previo }
      envio[id] = { [hoyo]: previo }
    } else {
      todas[id] = sin(id)
      envio[id] = { [hoyo]: QUITAR_CONCESION }
    }
  }
  if (ganoElHoyoPorConcesion(jugadores, scores, ganadorId, hoyo)) {
    quitarConcesion(rival)
    return { scores: todas, envio }
  }
  todas[rival] = { ...sin(rival), [hoyo]: CONCEDE }
  envio[rival] = { [hoyo]: CONCEDE }
  // Cambio de ganador: el que antes lo había dado deja de tenerlo concedido.
  if (concedio(scores, ganadorId, hoyo)) quitarConcesion(ganadorId)
  return { scores: todas, envio }
}
