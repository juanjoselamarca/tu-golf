import { handicapSinDatosDeCancha } from '@/golf/core/course-handicap'
import { esParDeHoyo } from '@/golf/core/holes'
import { isSharedBallFormat } from '@/golf/formats'
import type { RatingsDelTee } from '@/golf/ronda-libre/tarjeta-historica'
import { courseHcpDeLosRatings } from './ficha-del-jugador'

/**
 * Neto total de una tarjeta suelta del historial: bruto menos el hándicap de CANCHA del jugador en ese tee y esos
 * hoyos (Regla 6.1), nunca el índice. Siempre entero (la columna `total_neto` lo es: con el índice, un 12,4 hacía
 * fallar el guardado de la ronda, #771). Al plus se le suman golpes. Sin rating creíble usa el camino seguro de
 * siempre (`handicapSinDatosDeCancha`). null sin índice, o con bola compartida: esos golpes son del equipo.
 */
export function netoDeLaTarjeta(t: {
  gross: number
  indice: number | null | undefined
  ratings: RatingsDelTee | null
  /** Par por posición ("1".."N"). */
  parPerHole: Readonly<Record<string, number>> | null
  holesPlayed: number
  formatoJuego: string
}): number | null {
  if (t.indice == null || isSharedBallFormat(t.formatoJuego)) return null
  const pares = Array.from({ length: t.holesPlayed }, (_, i) => t.parPerHole?.[String(i + 1)])
  const par = pares.every(esParDeHoyo) ? pares.reduce<number>((s, p) => s + Number(p), 0) : null
  const hcp = (t.ratings && par != null ? courseHcpDeLosRatings(t.indice, t.ratings, par, t.holesPlayed) : null)
    ?? handicapSinDatosDeCancha(t.indice, t.holesPlayed <= 9)
  return t.gross - hcp
}
