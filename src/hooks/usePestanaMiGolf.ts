'use client'

import { useCallback, useState } from 'react'

import { PARAM_PESTANA, type PestanaMiGolf } from '@/lib/mi-golf/pestanas'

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
