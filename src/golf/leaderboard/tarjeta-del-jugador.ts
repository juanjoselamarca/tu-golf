// src/golf/leaderboard/tarjeta-del-jugador.ts
//
// FUENTE ÚNICA: cómo se cuenta la tarjeta que se abre al tocar a un jugador en la tabla de un torneo (la ficha y el
// en vivo). La tarjeta nunca puede decir otra cosa que su fila: mismo hándicap, misma modalidad, mismos hoyos.

import { hoyosJugadosDeLaRonda } from '@/golf/core/hoyos-jugados'
import type { ModoJuego } from '@/golf/core/rules'
import { redondearHandicapWHS } from '@/golf/core/stroke-index'
import { isMatchPlayFormat } from '@/golf/formats'
import { compiteSoloEnGross } from './board-rules'
import type { VistaDelBoard } from './types'

export interface JugadorDeLaTabla {
  /** El que reparte golpes. `null`: no tiene hándicap, o no viaja a este visor. */
  hcp: number | null
  sinIndice?: boolean
  /** Hoyos jugados. */
  holes: number
  claveEmpate?: string | null
}

export interface CuentaDeLaTarjeta {
  courseHandicap: number
  modo: 'gross' | 'neto'
  formato: string
}

export function cuentaDeLaTarjeta(
  p: JugadorDeLaTabla,
  torneo: { formato?: string | null; modoJuego: ModoJuego; vista: VistaDelBoard },
): CuentaDeLaTarjeta {
  const formato = torneo.formato ?? 'stroke_play'
  const esMatch = isMatchPlayFormat(formato)
  // Match play con las filas en bruto: la tarjeta también. El match reparte la DIFERENCIA de hándicaps con la tabla del
  // que recibe; esta tarjeta individual repartiría el hándicap completo y lo contradiría.
  // Sin el hándicap no se reparten golpes: un neto o unos puntos netos recalculados con 0 serían falsos. Quien no tiene
  // hándicap compite en gross: en la vista neta de un Stableford su tarjeta va por golpes, como su fila; en la gross,
  // por puntos.
  if (p.hcp == null || (esMatch && torneo.modoJuego === 'gross')) {
    const porGolpes = esMatch || (formato === 'stableford' && torneo.modoJuego === 'neto' && (!p.sinIndice || compiteSoloEnGross(p)))
    return { courseHandicap: 0, modo: 'gross', formato: porGolpes ? 'stroke_play' : formato }
  }
  return { courseHandicap: redondearHandicapWHS(p.hcp), modo: torneo.vista, formato }
}

/**
 * Solo los hoyos que juega la ronda: el catálogo trae los 18, y una tarjeta de 9 con los 18 muestra nueve en blanco y
 * reparte los golpes entre 18 hoyos (otro neto que el de la tabla). Estas tablas parten siempre en el 1
 * (`puedeSalirPorElDiez`: por el 10 solo bola compartida).
 */
export function hoyosDeLaTarjeta<T extends { numero: number }>(hoyos: readonly T[], totalHoyos: number): T[] {
  const juega = new Set(hoyosJugadosDeLaRonda(1, totalHoyos))
  return hoyos.filter((h) => juega.has(h.numero))
}
