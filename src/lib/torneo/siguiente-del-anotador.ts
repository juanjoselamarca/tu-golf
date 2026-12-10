/**
 * src/lib/torneo/siguiente-del-anotador.ts
 *
 * La acción principal del en vivo de un evento para quien anota (simulación LB Open 8-dic: tras finalizar la tarjeta
 * caía en el en vivo sin camino). El anotador del Ryder (hoyos 1-9) suele anotar después el Padre-Hijo (10-18):
 *  - Una pantalla del scorer que le toca (`tarjetaQueLeToca`): «Anotar P3 y P4», directo a ella.
 *  - Varias y ninguna es «la» del torneo que mira: las ofrece ahí mismo, una por pantalla (`varias`). Antes mandaba a
 *    «Elegir qué anotar», una vuelta por la portada que nadie entendía (Juanjo 10-dic: «no se entiende para dónde lleva»).
 *  - Ninguna: nada. La vuelta al evento es la flecha de la cabecera, la misma en todo el en vivo; no hay un segundo
 *    «Volver al evento».
 */

import { etiquetaAnotar, type TarjetaQueAnotaEnElEvento } from '@/golf/torneo/entrada-del-evento'
import { tarjetaQueLeToca, tarjetasAnotablesDelEvento } from '@/golf/torneo/tarjetas-anotables-del-evento'

export interface OpcionDeAnotar {
  href: string
  etiqueta: string
}

export type SiguientePasoDelAnotador =
  | ({ tipo: 'anotar' } & OpcionDeAnotar)
  | { tipo: 'varias'; etiqueta: string; opciones: OpcionDeAnotar[] }

/** El botón que despliega las tarjetas cuando anota varias: dice cuántas, no adónde lleva una pantalla intermedia. */
export function etiquetaAnotarVarias(cuantas: number): string {
  return `Anotar (${cuantas} tarjetas)`
}

export function siguientePasoDelAnotador({ tarjetas, torneos, torneoQueMira }: {
  tarjetas: ReadonlyArray<TarjetaQueAnotaEnElEvento>
  torneos: ReadonlyArray<{ slug: string; status: string | null }>
  /** El torneo de este en vivo: con varias tarjetas, se prefieren las suyas. */
  torneoQueMira: string
}): SiguientePasoDelAnotador | null {
  const anotables = tarjetasAnotablesDelEvento(tarjetas, torneos)
  const toca = tarjetaQueLeToca(anotables, torneoQueMira)
  if (toca.tipo === 'una') return { tipo: 'anotar', href: toca.tarjeta.href, etiqueta: etiquetaAnotar(toca.tarjeta.grupos) }
  if (toca.tipo === 'ninguna') return null
  // Varias: las del torneo que mira si tiene más de una; si no tiene ninguna, todas las del evento.
  const delTorneo = anotables.filter(t => t.torneoSlug === torneoQueMira)
  const lista = delTorneo.length > 1 ? delTorneo : anotables
  return {
    tipo: 'varias',
    etiqueta: etiquetaAnotarVarias(lista.length),
    opciones: lista.map(t => ({ href: t.href, etiqueta: etiquetaAnotar(t.grupos) })),
  }
}
