// Login y registro navegan DURO tras entrar (`navegarTrasEntrar`). Si el usuario vuelve atrás, el navegador puede
// restaurar la página desde el bfcache tal como quedó: con el botón en «Entrando…» para siempre. `pageshow` con
// `persisted` avisa esa restauración para soltar el estado de carga.

import { useEffect, useRef } from 'react'

/** Llama a `alVolver` cada vez que la página se restaura desde el bfcache (`pageshow` con `persisted`). */
export function useAlVolverDesdeBfcache(alVolver: () => void): void {
  const ultimo = useRef(alVolver)
  useEffect(() => {
    ultimo.current = alVolver
  })
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) ultimo.current()
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])
}
