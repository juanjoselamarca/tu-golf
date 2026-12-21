/**
 * src/lib/torneo/siguiente-del-anotador.ts
 *
 * La acción principal del en vivo de un torneo del evento para quien anota EN ESE TORNEO (Juanjo 11-dic: el anotador
 * que solo anota el Padre-Hijo veía «Anotar» en el leaderboard del Ryder, donde no anota):
 *  - Tiene tarjetas en curso en el torneo que mira: una → «Anotar P3 y P4», directo; varias → las ofrece ahí mismo, una
 *    por pantalla (`varias`; Juanjo 10-dic: nada de pasar por la portada).
 *  - No tiene ninguna ahí: nada… salvo que recién finalizó una tarjeta de ESTE torneo (`acabaDeFinalizarAqui`, simulación
 *    LB Open 8-dic: el anotador del Ryder, hoyos 1-9, pasa al Padre-Hijo, 10-18, y sin esto caía en el en vivo sin
 *    camino). Ahí se le ofrece su siguiente tarjeta del evento.
 *  La vuelta al evento es la flecha de la cabecera, la misma en todo el en vivo; no hay un segundo «Volver al evento».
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

export function siguientePasoDelAnotador({ tarjetas, torneos, torneoQueMira, acabaDeFinalizarAqui }: {
  tarjetas: ReadonlyArray<TarjetaQueAnotaEnElEvento>
  torneos: ReadonlyArray<{ slug: string; status: string | null }>
  /** El torneo de este en vivo. */
  torneoQueMira: string
  /** Quien mira acaba de finalizar una tarjeta que anotaba en `torneoQueMira` (verificado contra la base, no solo la URL). */
  acabaDeFinalizarAqui: boolean
}): SiguientePasoDelAnotador | null {
  const anotables = tarjetasAnotablesDelEvento(tarjetas, torneos)
  const delTorneo = anotables.filter(t => t.torneoSlug === torneoQueMira)
  // Solo quien anota en este torneo ve «Anotar» acá: con tarjetas suyas en curso, o recién salido de finalizar una.
  const lista = delTorneo.length > 0 ? delTorneo : acabaDeFinalizarAqui ? anotables : []
  if (lista.length === 0) return null
  const toca = tarjetaQueLeToca(lista, torneoQueMira)
  if (toca.tipo === 'una') return { tipo: 'anotar', href: toca.tarjeta.href, etiqueta: etiquetaAnotar(toca.tarjeta.grupos) }
  return {
    tipo: 'varias',
    etiqueta: etiquetaAnotarVarias(lista.length),
    opciones: lista.map(t => ({ href: t.href, etiqueta: etiquetaAnotar(t.grupos) })),
  }
}
