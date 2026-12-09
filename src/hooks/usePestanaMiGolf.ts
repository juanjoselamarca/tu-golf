'use client'

import { useCallback, useState } from 'react'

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

/**
 * Pestaña activa de Mi Golf. Cambiarla reescribe `?tab=` sin navegar (`replaceState`): no se
 * vuelve a cargar la página ni se suma una entrada al historial por cada toque, y un enlace o
 * una recarga abren la misma pestaña.
 */
export function usePestanaMiGolf(inicial: PestanaMiGolf) {
  const [activa, setActiva] = useState<PestanaMiGolf>(inicial)
  const cambiar = useCallback((p: PestanaMiGolf) => {
    setActiva(p)
    try {
      const url = new URL(window.location.href)
      if (p === 'resumen') url.searchParams.delete(PARAM_PESTANA)
      else url.searchParams.set(PARAM_PESTANA, p)
      window.history.replaceState(window.history.state, '', url)
    } catch {
      // Sin acceso al historial la pestaña igual cambia; solo no queda en la URL.
    }
  }, [])
  return { activa, cambiar }
}
