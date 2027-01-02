'use client'

import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

/**
 * La primera versión de un texto (de la más larga a la más corta) que cabe a lo ancho de `caja`; si ninguna cabe, la última.
 * `medida` lleva una hija por versión, invisible y sin partir. Se vuelve a medir si cambia el ancho, el tamaño de la letra o
 * el texto (`clave`). Sin layout (pruebas) se da por buena la primera.
 */
export function useVersionQueCabe(clave: string): { caja: RefObject<HTMLSpanElement | null>; medida: RefObject<HTMLSpanElement | null>; version: number } {
  const caja = useRef<HTMLSpanElement>(null)
  const medida = useRef<HTMLSpanElement>(null)
  const [version, setVersion] = useState(0)
  useLayoutEffect(() => {
    const c = caja.current
    const m = medida.current
    if (!c || !m) return
    const medir = () => {
      const anchos = [...m.children].map(v => (v as HTMLElement).offsetWidth)
      const cabe = c.clientWidth === 0 ? 0 : anchos.findIndex(a => a <= c.clientWidth)
      setVersion(cabe === -1 ? anchos.length - 1 : cabe)
    }
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(medir)
    ro.observe(c)
    ro.observe(m)
    return () => ro.disconnect()
  }, [clave])
  return { caja, medida, version }
}
