/**
 * src/lib/torneo/siguiente-del-anotador.ts
 *
 * Qué le ofrece el en vivo de un evento a quien anota (simulación LB Open 8-dic: tras finalizar la tarjeta caía en el
 * en vivo sin camino). El anotador del Ryder (hoyos 1-9) suele anotar después el Padre-Hijo (10-18):
 *  - Con una pantalla del scorer en curso en un torneo del evento que todavía acepta golpes: «Anotar P3 y P4», la
 *    acción principal (la primera, en el orden de `fetchPantallasQueAnotaEnElEvento`).
 *  - Sin ninguna, y recién llegado de finalizar su tarjeta (`?tarjeta=`): «Volver al evento», a la portada.
 *  - Si no: nada (el espectador no ve un botón que no es para él).
 */

import { etiquetaAnotar, rutaDelEvento, type TarjetaQueAnotaEnElEvento } from '@/golf/torneo/entrada-del-evento'
import { torneoAceptaScores } from '@/golf/tournament-live-status'

export type SiguientePasoDelAnotador =
  | { tipo: 'anotar'; href: string; etiqueta: string }
  | { tipo: 'volver'; href: string; etiqueta: string }

export const ETIQUETA_VOLVER_AL_EVENTO = 'Volver al evento'

export function siguientePasoDelAnotador({ tarjetas, torneos, eventoSlug, vieneDeFinalizar }: {
  tarjetas: ReadonlyArray<TarjetaQueAnotaEnElEvento>
  torneos: ReadonlyArray<{ slug: string; status: string | null }>
  eventoSlug: string
  vieneDeFinalizar: boolean
}): SiguientePasoDelAnotador | null {
  // La misma regla que el link del evento (`destinoDirectoDelAnotador`): una tarjeta que quedó «en curso» en un torneo
  // ya cerrado no se ofrece.
  const anotable = tarjetas.find(t => torneos.some(x => x.slug === t.torneoSlug && torneoAceptaScores(x.status)))
  if (anotable) return { tipo: 'anotar', href: anotable.href, etiqueta: etiquetaAnotar(anotable.grupos) }
  if (vieneDeFinalizar) return { tipo: 'volver', href: rutaDelEvento(eventoSlug), etiqueta: ETIQUETA_VOLVER_AL_EVENTO }
  return null
}
