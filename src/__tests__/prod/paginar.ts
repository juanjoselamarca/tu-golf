// Lectura paginada para los canarios de prod.
//
// PostgREST corta en 1.000 filas y NO avisa. Pedir un `.range()` más grande NO alcanza: `db-max-rows` es un techo del
// servidor, así que la respuesta vuelve truncada igual (`course_holes` tiene 3.300+ filas y se cortaba en 1.000: un
// tercio del catálogo sin mirar, con el canario en verde). Por eso se pagina.

import { expect } from 'vitest'

const PAGINA = 1_000

/** Tope de seguridad para no colgar el test si algo devuelve páginas infinitas. */
const MAX_PAGINAS = 100

/** Una respuesta de PostgREST, sin depender de sus tipos genéricos. */
type Respuesta = PromiseLike<{ data: unknown; error: { message?: string } | null }>

/**
 * Trae una consulta entera, página por página.
 *
 * `construir` recibe el rango y devuelve el query ya armado, para que cada caller use los tipos reales de supabase-js
 * y este helper no tenga que imitarlos. Cada query DEBE ordenar por una columna ÚNICA: con un ORDER BY no-único (o sin
 * ninguno) PostgREST no garantiza orden estable entre páginas y las filas se duplican o se pierden en los bordes — el
 * modo de falla del #254.
 */
export async function paginar<T>(que: string, construir: (desde: number, hasta: number) => Respuesta): Promise<T[]> {
  const out: T[] = []
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const desde = pagina * PAGINA
    const { data, error } = await construir(desde, desde + PAGINA - 1)
    expect(error, `error leyendo ${que}: ${error?.message}`).toBeNull()
    const filas = (data ?? []) as T[]
    out.push(...filas)
    if (filas.length < PAGINA) return out
  }
  throw new Error(`${que}: más de ${MAX_PAGINAS * PAGINA} filas — ¿paginación rota?`)
}
