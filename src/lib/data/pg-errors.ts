export type ErrorPg = { code?: string | null; message?: string } | null

/** La tabla todavía no existe en esta base (migración sin aplicar): PostgREST 'PGRST205' o Postgres '42P01'. */
export function esTablaAusente(error: ErrorPg): boolean {
  return !!error && (error.code === 'PGRST205' || error.code === '42P01')
}

/** SQLSTATE class 22 (data exception) or 23 (integrity violation): the same row would be rejected again on retry. */
export function isDataRejection(error: ErrorPg): boolean {
  return !!error?.code && /^2[23]/.test(error.code)
}
