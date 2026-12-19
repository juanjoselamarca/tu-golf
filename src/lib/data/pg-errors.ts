import { esColumnaInexistente } from '@/lib/red/codigos-postgrest'

export type ErrorPg = { code?: string | null; message?: string } | null

/** La tabla todavía no existe en esta base (migración sin aplicar): PostgREST 'PGRST205' o Postgres '42P01'. */
export function esTablaAusente(error: ErrorPg): boolean {
  return !!error && (error.code === 'PGRST205' || error.code === '42P01')
}

/** SQLSTATE class 22 (data exception) or 23 (integrity violation): the same row would be rejected again on retry. */
export function isDataRejection(error: ErrorPg): boolean {
  return !!error?.code && /^2[23]/.test(error.code)
}

/**
 * La columna todavía no existe en esta base (migración sin aplicar): PostgREST 'PGRST204' (insert/update con una
 * columna que no está en su caché) o Postgres '42703'. Con `columna`, solo si el mensaje la nombra: así reintentar sin
 * ESA columna no tapa la falta de otra.
 */
export function esColumnaAusente(error: ErrorPg, columna?: string): boolean {
  if (!error || !esColumnaInexistente(error.code)) return false
  return !columna || (error.message ?? '').includes(columna)
}

/**
 * Lee con una columna de una migración que la base puede no tener todavía: pide `columnas, opcional` y, SOLO si la
 * base no tiene ESA columna (`esColumnaAusente`), vuelve a leer sin ella (quien lee la trata como ausente). Cualquier
 * otro error vuelve tal cual.
 */
export async function leerConColumnaOpcional<R extends { error: ErrorPg }>(
  leer: (columnas: string) => PromiseLike<R>,
  columnas: string,
  opcional: string,
): Promise<R> {
  const con = await leer(`${columnas}, ${opcional}`)
  if (!esColumnaAusente(con.error, opcional)) return con
  return leer(columnas)
}
