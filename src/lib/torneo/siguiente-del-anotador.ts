/**
 * src/lib/torneo/siguiente-del-anotador.ts
 *
 * Qué le ofrece el en vivo de un evento a quien anota (simulación LB Open 8-dic: tras finalizar la tarjeta caía en el
 * en vivo sin camino). El anotador del Ryder (hoyos 1-9) suele anotar después el Padre-Hijo (10-18):
 *  - Con una pantalla del scorer en curso en un torneo del evento que todavía acepta golpes: «Anotar P3 y P4», la
 *    acción principal. Con varias, la del torneo que está mirando; si sigue ambiguo, «Elegir qué anotar» en la
 *    portada del evento (`tarjetaQueLeToca`: nunca adivina por el orden de la base).
 *  - Sin ninguna, y recién llegado de finalizar su tarjeta (`?tarjeta=`): «Volver al evento», a la portada.
 *  - Si no: nada (el espectador no ve un botón que no es para él).
 */

import { etiquetaAnotar, rutaDelEvento, rutaDeLaPortadaParaRevisar, type TarjetaQueAnotaEnElEvento } from '@/golf/torneo/entrada-del-evento'
import { tarjetaQueLeToca, tarjetasAnotablesDelEvento } from '@/golf/torneo/tarjetas-anotables-del-evento'

export type SiguientePasoDelAnotador =
  | { tipo: 'anotar'; href: string; etiqueta: string }
  | { tipo: 'elegir'; href: string; etiqueta: string }
  | { tipo: 'volver'; href: string; etiqueta: string }

export const ETIQUETA_VOLVER_AL_EVENTO = 'Volver al evento'
export const ETIQUETA_ELEGIR_QUE_ANOTAR = 'Elegir qué anotar'

export function siguientePasoDelAnotador({ tarjetas, torneos, eventoSlug, torneoQueMira, vieneDeFinalizar }: {
  tarjetas: ReadonlyArray<TarjetaQueAnotaEnElEvento>
  torneos: ReadonlyArray<{ slug: string; status: string | null }>
  eventoSlug: string
  /** El torneo de este en vivo: con varias tarjetas, se prefiere la suya. */
  torneoQueMira: string
  vieneDeFinalizar: boolean
}): SiguientePasoDelAnotador | null {
  const toca = tarjetaQueLeToca(tarjetasAnotablesDelEvento(tarjetas, torneos), torneoQueMira)
  if (toca.tipo === 'una') return { tipo: 'anotar', href: toca.tarjeta.href, etiqueta: etiquetaAnotar(toca.tarjeta.grupos) }
  // En la portada hay un botón por tarjeta (`?portada=1`: no redirige a ninguna).
  if (toca.tipo === 'elegir') return { tipo: 'elegir', href: rutaDeLaPortadaParaRevisar(eventoSlug), etiqueta: ETIQUETA_ELEGIR_QUE_ANOTAR }
  if (vieneDeFinalizar) return { tipo: 'volver', href: rutaDelEvento(eventoSlug), etiqueta: ETIQUETA_VOLVER_AL_EVENTO }
  return null
}
