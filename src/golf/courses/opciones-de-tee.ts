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
 * Orden de un selector plano de tees (chips del «Tee de salida», ronda libre): de más largo a más corto, con las dos
 * cartas de un mismo color JUNTAS y seguidas («Rojo · Varones», «Rojo · Damas»). Antes la lista salía en el orden de la
 * lectura: la carta propia por yardaje y la hermana al final por nombre, y «Rojo · Damas» quedaba primero y
 * «Rojo · Varones» último (foto de Juanjo, 18-dic).
 *
 * Cada color se ubica por su tee de varones (o sin género): el rating de damas no se compara con el de varones. Los
 * colores con yardaje van por yardaje. Uno sin yardaje se ubica por su rating entre los que sí lo tienen (justo después
 * del último de rating mayor): en Los Leones el dorado no trae yardaje y va después del blanco, no al final. Un rating
 * de varones idéntico al de damas del mismo color está copiado de la otra carta (Leones y Las Brisas: el rojo) y no
 * dice nada del largo: no cuenta. Sin yardaje ni rating útil, al final.
 *
 * Dentro del color, primero la carta propia del torneo (la que se está jugando) y después la hermana; en la misma carta,
 * Varones antes que Damas. Agrupa por el nombre exacto (sin mayúsculas): «Rojo» y «Rojo Damas» son dos colores.
 */
export function ordenarPorColor<T extends Omit<TeeElegible, 'id'> & { deOtraCarta?: boolean }>(tees: readonly T[]): T[] {
  const porColor = new Map<string, T[]>()
  for (const t of tees) {
    const color = t.nombre.trim().toLowerCase()
    porColor.set(color, [...(porColor.get(color) ?? []), t])
  }
  const cmp = (a: T, b: T) =>
    desc(a.yardaje_total, b.yardaje_total) || desc(a.rating, b.rating) || a.nombre.localeCompare(b.nombre, 'es')
  const esDamas = (t: T) => normalizeGender(t.genero) === 'F'
  const delColor = (grupo: T[]) =>
    [...grupo].sort((a, b) => Number(a.deOtraCarta === true) - Number(b.deOtraCarta === true)
      || Number(esDamas(a)) - Number(esDamas(b)) || cmp(a, b))

  // Con tees de varones en la lista, un color que solo existe en la carta de damas no se ubica por su rating: no se
  // compara con el de varones. Una lista solo de damas sí se ordena por su rating.
  const hayVarones = tees.some((t) => !esDamas(t))
  const colores = [...porColor.values()].map((grupo) => {
    const rep = [...grupo].sort(cmp).find((t) => !esDamas(t)) ?? [...grupo].sort(cmp)[0]
    const copiado = !esDamas(rep) && grupo.some((t) => esDamas(t) && t.rating != null && t.rating === rep.rating)
    const ratingIncomparable = copiado || (esDamas(rep) && hayVarones)
    return { grupo, rep, rating: ratingIncomparable ? null : rep.rating ?? null }
  })
  const porLargo = (a: (typeof colores)[number], b: (typeof colores)[number]) => cmp(a.rep, b.rep)
  const orden = colores.filter((c) => c.rep.yardaje_total != null).sort(porLargo)
  const sinYardaje = colores.filter((c) => c.rep.yardaje_total == null).sort(porLargo)
  for (const c of sinYardaje.filter((x) => x.rating != null)) {
    let i = 0
    orden.forEach((o, j) => { if (o.rating != null && o.rating >= c.rating!) i = j + 1 })
    orden.splice(i, 0, c)
  }
  orden.push(...sinYardaje.filter((x) => x.rating == null))
  return orden.flatMap((c) => delColor(c.grupo))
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
