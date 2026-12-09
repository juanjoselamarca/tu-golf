'use client'

import { useCallback, useState } from 'react'
import { useSearchParams } from 'next/navigation'

import { PARAM_PESTANA, pestanaDeParam, type PestanaMiGolf } from '@/lib/mi-golf/pestanas'

/**
 * Pestaña activa de Mi Golf. Cambiarla reescribe `?tab=` sin navegar (`replaceState`): no se
 * vuelve a cargar la página ni se suma una entrada al historial por cada toque, y un enlace o
 * una recarga abren la misma pestaña.
 *
 * Sigue a la URL: navegar a Mi Golf sin `?tab=` (el enlace de la barra) vuelve al Resumen
 * aunque la página no se desmonte. Next sincroniza `replaceState` con `useSearchParams`, así
 * que el propio cambio de pestaña no la pisa. `inicial` (lo que leyó el servidor) también manda
 * cuando cambia.
 */
export function usePestanaMiGolf(inicial: PestanaMiGolf) {
  const deLaUrl = pestanaDeParam(useSearchParams()?.get(PARAM_PESTANA))
  const [activa, setActiva] = useState<PestanaMiGolf>(inicial)
  // `deLaUrl: inicial`: si al montar la URL ya dice otra pestaña (el servidor y el cliente no
  // coinciden), el primer render la detecta como cambio y manda la URL.
  const [vistas, setVistas] = useState({ inicial, deLaUrl: inicial as PestanaMiGolf })
  // Ajuste durante el render (patrón de React para derivar estado de props), sin efecto.
  if (vistas.inicial !== inicial || vistas.deLaUrl !== deLaUrl) {
    setVistas({ inicial, deLaUrl })
    setActiva(vistas.deLaUrl !== deLaUrl ? deLaUrl : inicial)
  }
  const cambiar = useCallback((p: PestanaMiGolf) => {
    setActiva(p)
    try {
      const url = new URL(window.location.href)
      if (p === 'resumen') url.searchParams.delete(PARAM_PESTANA)
      else url.searchParams.set(PARAM_PESTANA, p)
      // Estado null, como en la guía de Next: él copia su estado interno. Pasarle `window.history.state`
      // (trae su marca `__NA`) le hace creer que la llamada es suya y NO actualiza `useSearchParams`:
      // después «Mi Golf» en la barra (/dashboard) no volvía al Resumen. Igual que usePestanaDelPanel.
      window.history.replaceState(null, '', url)
    } catch {
      // Sin acceso al historial la pestaña igual cambia; solo no queda en la URL.
    }
  }, [])
  return { activa, cambiar }
}
