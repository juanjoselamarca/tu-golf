'use client'

import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

/**
 * ¿Lo que mide `medida` (el texto entero, invisible y sin partir) cabe a lo ancho de `caja`? Se vuelve a medir si cambia el
 * ancho, el tamaño de la letra o el texto. Sin layout (pruebas) se da por bueno: queda el texto entero.
 */
export function useCabeEnteroEnLinea(texto: string): { caja: RefObject<HTMLSpanElement | null>; medida: RefObject<HTMLSpanElement | null>; cabe: boolean } {
  const caja = useRef<HTMLSpanElement>(null)
  const medida = useRef<HTMLSpanElement>(null)
  const [cabe, setCabe] = useState(true)
  useLayoutEffect(() => {
    const c = caja.current
    const m = medida.current
    if (!c || !m) return
    const medir = () => setCabe(c.clientWidth === 0 || m.offsetWidth <= c.clientWidth)
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(medir)
    ro.observe(c)
    ro.observe(m)
    return () => ro.disconnect()
  }, [texto])
  return { caja, medida, cabe }
}
