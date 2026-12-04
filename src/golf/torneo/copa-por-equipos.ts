// src/golf/torneo/copa-por-equipos.ts
//
// Copa por equipos (tipo Ryder) en el editor de torneos. FUENTE ÚNICA de la regla del editor, que es la MISMA del
// motor (`ladosDeLaCopa`, src/lib/data/tournaments/copa.ts): un torneo de match play con EXACTAMENTE dos categorías es
// una copa, y esas dos categorías son sus equipos. `esCopaPorEquipos` es el predicado de todos: editor, inicio y hoja. El editor las muestra como «Equipos» para que el organizador no
// tenga que saber ese detalle: elige «Por equipos (copa)» y escribe los dos nombres.

import { isMatchPlayFormat } from '@/golf/formats'

export const EQUIPOS_DE_UNA_COPA = 2
export const COPY_POR_EQUIPOS = 'Por equipos (copa)'

/** Lo mínimo que este módulo necesita de una categoría del borrador. */
export type CategoriaDelBorrador = { id: string; name: string }

/** ¿El borrador es una copa por equipos? Match play con exactamente dos categorías (la regla del motor). */
export function esCopaPorEquipos(formato: string | null | undefined, categorias: ReadonlyArray<unknown> | null | undefined): boolean {
  return isMatchPlayFormat(formato) && (categorias?.length ?? 0) === EQUIPOS_DE_UNA_COPA
}

/** El aviso de nombres repetidos o vacíos: el mismo en el editor y al crear. */
export const COPY_NOMBRES_DE_EQUIPO = 'Cada equipo necesita un nombre distinto.'

/** ¿Los dos equipos tienen nombre y son distintos? (sin mirar mayúsculas ni espacios de más). */
export function nombresDeEquiposValidos(categorias: ReadonlyArray<CategoriaDelBorrador>): boolean {
  const nombres = categorias.map((c) => (c.name ?? '').trim().toLocaleLowerCase('es'))
  return nombres.every((n) => n.length > 0) && new Set(nombres).size === nombres.length
}

/** ¿Agregar una categoría más convertiría el borrador en copa sin que el organizador lo elija? */
export function agregarCategoriaLoHariaCopa(formato: string | null | undefined, categorias: ReadonlyArray<unknown> | null | undefined): boolean {
  return isMatchPlayFormat(formato) && (categorias?.length ?? 0) === EQUIPOS_DE_UNA_COPA - 1
}

/**
 * Las categorías al elegir «Por equipos (copa)»: quedan exactamente dos. Conserva las dos primeras que ya existan
 * (con sus nombres) y crea las que falten como «Equipo 1» / «Equipo 2».
 */
export function categoriasDeUnaCopa<C extends CategoriaDelBorrador>(categorias: readonly C[], nueva: (nombre: string) => C): C[] {
  const equipos = categorias.slice(0, EQUIPOS_DE_UNA_COPA)
  while (equipos.length < EQUIPOS_DE_UNA_COPA) equipos.push(nueva(`Equipo ${equipos.length + 1}`))
  return equipos
}

/** Las categorías al salir de «Por equipos»: queda una sola (con dos, el motor lo seguiría tratando como copa). */
export function categoriasSinCopa<C extends CategoriaDelBorrador>(categorias: readonly C[]): C[] {
  return categorias.slice(0, 1)
}
