/**
 * FUENTE ÚNICA del rótulo del nueve que juega un torneo de 9 hoyos: «Front 9» (hoyos 1-9) o «Back 9» (10-18).
 * Los hoyos salen de `hoyosDeLaRondaDelTorneo` (la fuente del motor) con el formato RESUELTO (`resolveFormatoJuego`:
 * `formato_juego` y, si falta, `format`), así que un 9 que no puede salir por el 10 dice el nueve que de verdad juega.
 * Con 18 hoyos no hay nueve que nombrar: null.
 * La usan la invitación pública («C.G. Los Leones · Front 9»), el panel «Para jugar» («Front 9 · Out») y la
 * aclaración de la escala del HCP.
 */
import { resolveFormatoJuego } from '@/golf/formats'
import { mitadJugada, type MitadDeLaCancha } from '@/golf/core/hoyos-jugados'
import { hoyosDeLaRondaDelTorneo } from './tarjeta-del-grupo'

export interface TorneoConNueve {
  hole_count?: number | null
  hoyo_inicio: unknown
  formato_juego?: string | null
  format?: string | null
}

/** Jerga de golf: no se traduce. */
export const ROTULO_DEL_NUEVE: Record<MitadDeLaCancha, string> = { front: 'Front 9', back: 'Back 9' }
/** Cómo se llama cada nueve en la tarjeta del club: la ida (Out) y la vuelta (In). */
export const MITAD_DE_LA_TARJETA: Record<MitadDeLaCancha, string> = { front: 'Out', back: 'In' }

export function nueveQueSeJuega(t: TorneoConNueve): MitadDeLaCancha | null {
  if (t.hole_count !== 9) return null
  return mitadJugada(hoyosDeLaRondaDelTorneo(t.hoyo_inicio, 9, resolveFormatoJuego(t)))
}

/** «Front 9» / «Back 9»; null con 18 hoyos. */
export function rotuloDelNueve(t: TorneoConNueve): string | null {
  const nueve = nueveQueSeJuega(t)
  return nueve ? ROTULO_DEL_NUEVE[nueve] : null
}
