// Pestañas de Mi Golf y su parámetro de URL. Módulo sin 'use client': la página (server) lee
// `?tab=` con `pestanaDeParam` y el hook del cliente la cambia.

/** Pestañas de Mi Golf, en el orden en que se muestran. */
export const PESTANAS_MI_GOLF = ['resumen', 'rondas', 'torneos'] as const
export type PestanaMiGolf = (typeof PESTANAS_MI_GOLF)[number]

/** Parámetro de la URL que guarda la pestaña (`/dashboard?tab=rondas`). */
export const PARAM_PESTANA = 'tab'

/** La pestaña de un `?tab=`; cualquier otro valor (o ninguno) es el Resumen. */
export function pestanaDeParam(valor: string | string[] | null | undefined): PestanaMiGolf {
  const v = Array.isArray(valor) ? valor[0] : valor
  return (PESTANAS_MI_GOLF as readonly string[]).includes(v ?? '') ? (v as PestanaMiGolf) : 'resumen'
}
