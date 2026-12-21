'use client'

import { useEffect, type RefObject } from 'react'
import { VAR_AVISOS_SOBRE_BARRA } from '@/hooks/useToast'

/**
 * El alto real de una barra fija de abajo del panel (cambia con el ancho): la página lo usa de holgura inferior para
 * que la barra nunca tape la última fila. La misma medida sube los avisos flotantes (`ToastContainer`) por encima de
 * la barra: «Horarios generados» tapaba los botones (A6, 07-dic).
 */
export function useAltoDeLaBarraFija(ref: RefObject<HTMLElement | null>, onAltura?: (px: number) => void) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const raiz = document.documentElement
    const informar = () => {
      const caja = el.getBoundingClientRect()
      onAltura?.(caja.height)
      // La distancia desde el borde inferior de la pantalla hasta el TOPE de la barra, no su alto: en el teléfono la
      // barra va sobre el nav si lo hay (`.organizador-barra-acciones`, bottom --bottom-nav-height) y con el alto solo el aviso
      // caía encima de «Revisar e iniciar» (revisión Fable, 07-dic). Escondida (alto 0): sin variable, manda el 88.
      const sobre = caja.height > 0 ? Math.round(window.innerHeight - caja.top) + 12 : 0
      raiz.style.setProperty(VAR_AVISOS_SOBRE_BARRA, `${sobre}px`)
    }
    informar()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(informar)
    ro?.observe(el)
    // Al cruzar los 767 px cambia el `bottom` de la barra sin cambiar su alto: el ResizeObserver no se entera.
    window.addEventListener('resize', informar)
    return () => { ro?.disconnect(); window.removeEventListener('resize', informar); raiz.style.removeProperty(VAR_AVISOS_SOBRE_BARRA) }
  }, [ref, onAltura])
}
