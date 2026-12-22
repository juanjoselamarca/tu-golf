'use client'

import { useCallback, useEffect, useRef } from 'react'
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
  // Hasta cuándo vale el pedido de llevar a la tabla (0 = ninguno). Ref y no estado: el cambio de pestaña ya re-renderiza.
  const pedidoHasta = useRef(0)
  useEffect(() => {
    if (pedidoHasta.current === 0 || pestana !== 'inscritos') return
    if (Date.now() > pedidoHasta.current) { pedidoHasta.current = 0; return }
    const ancla = document.getElementById(idDelAncla)
    if (!ancla) return // la tabla todavía no se pinta (tees cargando): se reintenta con el próximo render
    ancla.scrollIntoView({ block: 'start' })
    pedidoHasta.current = 0
  })
  return useCallback((destino: PestanaDelPanel) => {
    irA(destino)
    // Si la tabla no aparece pronto (sin inscritos, lectura lenta), no se salta a ella más tarde por sorpresa.
    if (destino === 'inscritos') pedidoHasta.current = Date.now() + ESPERA_MAXIMA_MS
  }, [irA])
}
