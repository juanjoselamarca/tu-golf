'use client'

import { useCallback, useEffect, useState } from 'react'
import type { PestanaDelPanel } from './usePestanaDelPanel'

/** Cuánto se espera a que la tabla se pinte para llevar a ella. */
const ESPERA_MAXIMA_MS = 3000

/**
 * Las filas del panel v4 que llevan a «Inscritos» (p. ej. «Tees y HCP: 9 tees sugeridos por confirmar») entran
 * directo a la tabla, no al tope de la pestaña: el panel no tiene encabezado y la pestaña sí, y el scroll quedaba
 * donde estaba la fila. `idDelAncla` es el id del elemento al que se llega (con su `scroll-margin-top`).
 */
export function useEntrarALaTabla(
  pestana: PestanaDelPanel,
  irA: (destino: PestanaDelPanel) => void,
  idDelAncla: string,
) {
  const [pendiente, setPendiente] = useState(false)
  useEffect(() => {
    if (!pendiente || pestana !== 'inscritos') return
    const ancla = document.getElementById(idDelAncla)
    if (!ancla) return // la tabla todavía no se pinta (tees cargando): se reintenta con el próximo render
    ancla.scrollIntoView({ block: 'start' })
    setPendiente(false)
  })
  return useCallback((destino: PestanaDelPanel) => {
    irA(destino)
    if (destino !== 'inscritos') return
    setPendiente(true)
    // Si la tabla no aparece pronto (sin inscritos, lectura lenta), no se salta a ella más tarde por sorpresa.
    setTimeout(() => setPendiente(false), ESPERA_MAXIMA_MS)
  }, [irA])
}
