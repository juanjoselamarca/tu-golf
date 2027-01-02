'use client'

import { useEffect, useState, type RefObject } from 'react'

/** true desde que el elemento está a menos de una pantalla de verse: lo pesado se baja ahí y no al entrar. */
export function useCerca(elemento: RefObject<HTMLElement | null>): boolean {
  const [cerca, setCerca] = useState(false)
  useEffect(() => {
    if (!elemento.current) return
    if (typeof IntersectionObserver === 'undefined') { const t = setTimeout(() => setCerca(true)); return () => clearTimeout(t) }
    const ojo = new IntersectionObserver((vistas) => { if (vistas.some((v) => v.isIntersecting)) { setCerca(true); ojo.disconnect() } }, { rootMargin: '100% 0px' })
    ojo.observe(elemento.current)
    return () => ojo.disconnect()
  }, [elemento])
  return cerca
}
