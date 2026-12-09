/**
 * src/golf/ronda-libre/ficha-del-jugador.ts
 *
 * Golf puro de «la tarjeta de un jugador se mide con la ficha de SU género» (#1055): la ronda libre apunta a UNA
 * ficha (la que eligió el creador con «Varones / Damas») y en un grupo mixto cada uno juega la de su género. Si se
 * cambia de ficha, TODO lo del historial sale de esa ficha: ratings (del tee verificado), par y SI de cada hoyo, y el
 * nombre de la cancha cuando el de la ronda trae el marcador de género. Sin lecturas: la capa de datos es
 * `src/lib/data/ficha-de-la-tarjeta.ts`.
 */

import { courseHandicapDeLaCancha, ratingsPublicadosDe9, type TeeRatings } from '@/golf/core/course-handicap'
import { mitadJugada } from '@/golf/core/hoyos-jugados'
import { courseGenderMarker } from '@/golf/courses/course-name'
import type { HoyoDelMatch } from '@/golf/ronda-libre/match-de-la-ronda'
import type { RatingsDelTee } from '@/golf/ronda-libre/tarjeta-historica'
import { ratingsDe9DelDiferencial } from '@/lib/indice-golfers'

/** CR y slope del tee verificado de la ficha (18 hoyos, y los publicados del nueve que se jugó en una ronda de 9). */
export function ratingsDelTeeVerificado(
  tee: Partial<TeeRatings> & { rating: number; slope: number },
  hoyos: readonly number[],
): RatingsDelTee {
  const mitad = mitadJugada(hoyos)
  return { cr: tee.rating, slope: tee.slope, nineHole: mitad ? ratingsPublicadosDe9(tee, mitad) : null }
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

/**
 * Course handicap COMPLETO (100 %) del dueño de la tarjeta con SU ficha: los ratings de su tee verificado y el par de
 * los hoyos de la ronda en esa ficha (en 9 hoyos, los CR/slope de 9 del diferencial). Es el CH de sus estimados WHS
 * (match play); el match y el rival siguen con el de la ronda. null si el rating no es creíble contra ese par: entonces
 * se queda el CH de la ronda.
 */
export function courseHcpConLaFicha(
  indice: number,
  ratings: RatingsDelTee,
  hoyos: readonly HoyoDelMatch[],
  roundHoles: number,
): number | null {
  if (hoyos.length === 0) return null
  return courseHcpDeLosRatings(indice, ratings, hoyos.reduce((s, h) => s + h.par, 0), roundHoles)
}

/**
 * FUENTE ÚNICA del course handicap de una tarjeta con ratings ya resueltos de un tee (Regla 6.1): CR/slope de 18, o en
 * 9 hoyos los de 9 que usa el diferencial (publicados o CR/2), contra el par de los hoyos jugados. null sin rating o si
 * no es creíble (no se aproxima con el índice: un CH bajo el real bajaría el tope WHS). La usan la tarjeta con la
 * ficha del jugador y el ajuste WHS de una fila del historial (`courseHcpDeLaFila`).
 */
export function courseHcpDeLosRatings(
  indice: number,
  ratings: RatingsDelTee,
  par: number,
  roundHoles: number,
): number | null {
  const { cr, slope } = ratings
  if (cr == null || slope == null) return null
  if (roundHoles <= 9) {
    const r9 = ratingsDe9DelDiferencial(cr, slope, ratings.nineHole)
    return courseHandicapDeLaCancha(indice, { slope: r9.slope9h, courseRating: r9.cr9h, par, is9Hole: true }, roundHoles)
  }
  return courseHandicapDeLaCancha(indice, { slope, courseRating: cr, par }, roundHoles)
}
