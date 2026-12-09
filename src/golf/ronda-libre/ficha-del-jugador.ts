/**
 * src/golf/ronda-libre/ficha-del-jugador.ts
 *
 * Golf puro de «la tarjeta de un jugador se mide con la ficha de SU género» (#1055): la ronda libre apunta a UNA
 * ficha (la que eligió el creador con «Varones / Damas») y en un grupo mixto cada uno juega la de su género. Si se
 * cambia de ficha, TODO lo del historial sale de esa ficha: ratings (del tee verificado), par y SI de cada hoyo, y el
 * nombre de la cancha cuando el de la ronda trae el marcador de género. Sin lecturas: la capa de datos es
 * `src/lib/data/ficha-de-la-tarjeta.ts`.
 */

import { ratingsPublicadosDe9, type TeeRatings } from '@/golf/core/course-handicap'
import { mitadJugada } from '@/golf/core/hoyos-jugados'
import { courseGenderMarker } from '@/golf/courses/course-name'
import type { HoyoDelMatch } from '@/golf/ronda-libre/match-de-la-ronda'
import type { RatingsDelTee } from '@/golf/ronda-libre/tarjeta-historica'

/** CR y slope del tee verificado de la ficha (18 hoyos, y los publicados del nueve que se jugó en una ronda de 9). */
export function ratingsDelTeeVerificado(
  tee: Partial<TeeRatings> & { rating: number; slope: number },
  hoyos: readonly number[],
): RatingsDelTee {
  const mitad = mitadJugada(hoyos)
  return { cr: tee.rating, slope: tee.slope, nineHole: mitad ? ratingsPublicadosDe9(tee, mitad) : null }
}

/**
 * Par y SI de cada hoyo de la ronda en la ficha del jugador, o null si la ficha no los tiene TODOS (un hoyo sin par
 * o sin SI): entonces no se cambia de ficha, porque la tarjeta quedaría con par o SI de dos cartas mezcladas.
 */
export function hoyosDeLaFichaParaLaRonda(
  catalogo: ReadonlyArray<{ numero: number; par: number | null; stroke_index: number | null }>,
  hoyos: readonly number[],
): HoyoDelMatch[] | null {
  const porNumero = new Map(catalogo.map((h) => [h.numero, h]))
  const out: HoyoDelMatch[] = []
  for (const numero of hoyos) {
    const h = porNumero.get(numero)
    if (!h || typeof h.par !== 'number' || h.par <= 0 || typeof h.stroke_index !== 'number' || h.stroke_index <= 0) return null
    out.push({ numero, par: h.par, stroke_index: h.stroke_index })
  }
  return out
}

/** Par por hoyo (el `parMap` del scorer) desde los hoyos de la ficha. */
export function parMapDe(hoyos: readonly HoyoDelMatch[]): Record<number, number> {
  return Object.fromEntries(hoyos.map((h) => [h.numero, h.par]))
}

/**
 * Nombre de cancha de la fila del historial, coherente con su ficha: si el de la ronda trae un marcador de género
 * («… (VARONES)»), el de la ficha del jugador; si no (lo habitual: «Sur - Norte»), el de la ronda tal cual.
 */
export function nombreDeCanchaDeLaFicha(nombreDeLaRonda: string, nombreDeLaFicha: string): string {
  return courseGenderMarker(nombreDeLaRonda) ? nombreDeLaFicha : nombreDeLaRonda
}
