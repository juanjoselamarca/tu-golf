/**
 * Cuánto falta para una fecha, en palabras — FUENTE ÚNICA de «Hoy» / «Mañana» / «En N días».
 * Recibe los días calendario de Chile que da `diasHastaFecha` (0 = hoy, negativo = pasó).
 * Antes había dos copias inline (Mi Golf y el countdown del torneo).
 */

/** `en` → «En 5 días» (listas); `faltan` → «Faltan 5 días» (countdown del torneo). */
export type FormaDeLaEtiqueta = 'en' | 'faltan'

/** null si no hay fecha o ya pasó: una fecha pasada nunca dice «Hoy». */
export function etiquetaDeDias(dias: number | null | undefined, forma: FormaDeLaEtiqueta = 'en'): string | null {
  if (dias == null || !Number.isFinite(dias) || dias < 0) return null
  if (dias === 0) return 'Hoy'
  if (dias === 1) return 'Mañana'
  return forma === 'faltan' ? `Faltan ${dias} días` : `En ${dias} días`
}
