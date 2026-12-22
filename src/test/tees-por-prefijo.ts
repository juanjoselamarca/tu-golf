/**
 * src/test/tees-por-prefijo.ts — lo que la base devuelve a la búsqueda de un tee por nombre (`teeDeLaFichaPorNombre`:
 * `course_tees … ilike('nombre', '<tee>%')`, sin `maybeSingle`): una LISTA de filas, cada una con su `nombre`.
 *
 * Los clientes falsos de varios tests se escribieron cuando esa búsqueda pedía una sola fila (`limit(1).maybeSingle()`)
 * y simulan el tee como una fila suelta y sin nombre. Esto la convierte en lo que la base contestaría: el nombre
 * buscado (el patrón sin el `%`) si la fila no trae uno.
 */
export function teesComoLosDevuelveLaBase(data: unknown, patron: string | undefined): unknown[] {
  if (data == null) return []
  const nombre = (patron ?? '').replace(/%$/, '')
  const filas = Array.isArray(data) ? data : [data]
  return filas.map((f) => (f && typeof f === 'object' && !('nombre' in f) ? { nombre, ...f } : f))
}
