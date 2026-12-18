// src/golf/courses/opciones-de-tee.ts
//
// Cómo se le muestran los tees a quien elige uno (organizador asignando el tee de un inscrito). Solo presentación:
// no decide qué tee se guarda ni cómo se resuelve (eso es `resolvePlayerTee`).
//
// - Mismo formato para todos: el nombre con mayúscula inicial (`teeLabel`), sin yardas ni slope.
// - De más largo a más corto: yardaje, y sin yardaje, rating (el catálogo FedeGolf trae tees sin yardaje).
// - Varones y Damas separados cuando la lista trae las dos cartas.

import { teeLabel } from './category-tee-options'
import { etiquetaDelTee, normalizeGender, type CourseGender } from './gender-variant'
import { teeConRatings, type TeeSource } from './resolve-player-tee'
import { sinRojoDeVarones } from './tee-solo-damas'

export interface TeeElegible {
  id: string
  nombre: string
  genero?: string | null
  yardaje_total?: number | null
  rating?: number | null
  slope?: number | null
}

/** Motivo visible de una opción que no se puede elegir: sin rating o slope el tee no da HCP (`teeConRatings`). */
export const MOTIVO_TEE_SIN_RATING = 'sin rating'

export interface GrupoDeTees<T extends TeeElegible> {
  /** «Varones» / «Damas»; null = sin título (la lista no mezcla cartas, o el tee no trae género). */
  titulo: string | null
  /**
   * `elegible` = el tee tiene rating y slope (`teeConRatings`, el mismo criterio del gate de inicio y de
   * `teeDelInscrito`): uno sin ellos cuenta como «sin tee», así que se muestra deshabilitado con su motivo.
   */
  opciones: Array<{ tee: T; etiqueta: string; elegible: boolean }>
}

const desc = (a: number | null | undefined, b: number | null | undefined) =>
  a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : b - a

/** De más largo a más corto: yardaje, después rating, después nombre (para que el orden sea estable). */
export function ordenarDeLargoACorto<T extends TeeElegible>(tees: readonly T[]): T[] {
  return [...tees].sort(
    (a, b) => desc(a.yardaje_total, b.yardaje_total) || desc(a.rating, b.rating) || a.nombre.localeCompare(b.nombre, 'es'),
  )
}

/**
 * Nombre visible de un tee dentro de una lista: mayúscula inicial y, si otro tee se llama igual en la otra carta,
 * «· Damas» / «· Varones» (`etiquetaDelTee`, la fuente del sufijo). «rojo» → «Rojo · Damas».
 */
export function nombreVisibleDelTee(tee: TeeElegible, todos: readonly TeeElegible[]): string {
  const sufijo = etiquetaDelTee(tee, todos).slice(tee.nombre.length)
  return teeLabel(tee.nombre) + sufijo
}

/**
 * Las opciones del selector, agrupadas. Con las dos cartas en la lista: Varones, después Damas (cada grupo de más
 * largo a más corto; dentro del grupo no hace falta el sufijo de género) y al final los tees sin género. Con una
 * sola carta: un solo grupo sin título.
 */
export function teesParaElegir<T extends TeeElegible>(todosLosTees: readonly T[]): GrupoDeTees<T>[] {
  // Rojo es solo de damas (`tee-solo-damas.ts`): la fila rojo/M de la ficha VARONES no se ofrece.
  const tees = sinRojoDeVarones(todosLosTees)
  const ordenados = ordenarDeLargoACorto(tees)
  const deGenero = (g: CourseGender | null) => ordenados.filter((t) => normalizeGender(t.genero) === g)
  const varones = deGenero('M')
  const damas = deGenero('F')
  if (varones.length === 0 || damas.length === 0) {
    return [{ titulo: null, opciones: ordenados.map((tee) => ({ tee, etiqueta: nombreVisibleDelTee(tee, tees), elegible: teeConRatings(tee) })) }]
  }
  const grupo = (titulo: string | null, lista: T[]): GrupoDeTees<T> => ({
    titulo,
    opciones: lista.map((tee) => ({ tee, etiqueta: teeLabel(tee.nombre), elegible: teeConRatings(tee) })),
  })
  const sinGenero = deGenero(null)
  return [grupo('Varones', varones), grupo('Damas', damas), ...(sinGenero.length ? [grupo(null, sinGenero)] : [])]
}

/**
 * Texto de la opción «sin tee propio»: dice cuál se le va a aplicar y de dónde sale, en vez de «Sin asignar (hereda)».
 * `tee`/`source` son lo que devuelve `resolvePlayerTee` sin tee manual.
 */
export function textoDelTeePorDefecto(
  heredado: { tee: TeeElegible | null; source: TeeSource },
  todos: readonly TeeElegible[],
): string {
  if (!heredado.tee || heredado.source === 'none' || heredado.source === 'manual') return 'Sin tee asignado'
  const nombre = nombreVisibleDelTee(heredado.tee, todos)
  return heredado.source === 'category' ? `El de su categoría (${nombre})` : `El del torneo (${nombre})`
}
