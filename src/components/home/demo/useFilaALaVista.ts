'use client'

import type { MouseEvent, RefObject } from 'react'
import { movimientoReducido } from '@/hooks/en-vivo/useMovimientoReducido'

/**
 * La fila que se abre queda arriba en la pantalla del teléfono de muestra. Mueve solo esa pantalla, nunca la página
 * (`scrollIntoView` movería las dos). Para el `onClick` de la caja que hace scroll.
 */
export function useFilaALaVista(caja: RefObject<HTMLElement | null>, filas: string) {
  return (e: MouseEvent) => {
    const fila = (e.target as HTMLElement).closest<HTMLElement>(filas)
    const c = caja.current
    if (!fila || !c) return
    // Dos cuadros: la tarjeta ya está en el DOM y medida.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!fila.querySelector('[aria-expanded="true"]')) return
      const zoom = c.getBoundingClientRect().height / c.offsetHeight || 1
      const top = c.scrollTop + (fila.getBoundingClientRect().top - c.getBoundingClientRect().top) / zoom
      c.scrollTo({ top, behavior: movimientoReducido() ? 'auto' : 'smooth' })
    }))
  }
}
