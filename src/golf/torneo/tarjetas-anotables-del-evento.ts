/**
 * src/golf/torneo/tarjetas-anotables-del-evento.ts
 *
 * FUENTE ÚNICA de «qué tarjetas puede anotar ahora este anotador en el evento» y de «cuál le toca». Antes cada pantalla
 * lo decidía a su manera: el link del evento (`destinoDirectoDelAnotador`) iba directo solo con una, y el en vivo tras
 * finalizar tomaba la primera que llegaba de la base (`find`, por `created_at` desc: la más nueva, a ciegas; Fable
 * #1026 P1-2). Hoy la usan los dos: el en vivo (`siguientePasoDelAnotador`) y el link (`destinoDirectoDelAnotador`).
 */

import type { TarjetaQueAnotaEnElEvento } from './entrada-del-evento'
import { torneoAceptaScores } from '@/golf/tournament-live-status'

/**
 * Las pantallas del scorer que se pueden anotar: las de un torneo del evento que todavía acepta golpes. Una tarjeta que
 * quedó «en curso» en un torneo ya cerrado no cuenta (no secuestra el link ni se ofrece después del evento).
 */
export function tarjetasAnotablesDelEvento<T extends Pick<TarjetaQueAnotaEnElEvento, 'torneoSlug'>>(
  tarjetas: ReadonlyArray<T>,
  torneos: ReadonlyArray<{ slug: string; status: string | null }>,
): T[] {
  return tarjetas.filter(t => torneos.some(x => x.slug === t.torneoSlug && torneoAceptaScores(x.status)))
}

/** Cuál le toca: una sola → esa; varias → la única del torneo que está mirando; si sigue ambiguo → que elija. */
export type TarjetaQueLeToca<T> = { tipo: 'una'; tarjeta: T } | { tipo: 'elegir' } | { tipo: 'ninguna' }

export function tarjetaQueLeToca<T extends Pick<TarjetaQueAnotaEnElEvento, 'torneoSlug'>>(
  anotables: ReadonlyArray<T>,
  torneoQueMira: string | null,
): TarjetaQueLeToca<T> {
  if (anotables.length === 0) return { tipo: 'ninguna' }
  if (anotables.length === 1) return { tipo: 'una', tarjeta: anotables[0] }
  const delTorneo = torneoQueMira ? anotables.filter(t => t.torneoSlug === torneoQueMira) : []
  return delTorneo.length === 1 ? { tipo: 'una', tarjeta: delTorneo[0] } : { tipo: 'elegir' }
}
