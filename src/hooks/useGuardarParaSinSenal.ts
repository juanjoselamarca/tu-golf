'use client'

import { useEffect } from 'react'
import { guardarParaSinSenal } from '@/lib/pwa/sin-senal'

/**
 * El scorer queda guardado para abrir sin señal (`src/lib/pwa/sin-senal.ts`): al montar, la página y sus archivos; al
 * ocultarse (pantalla bloqueada, cambio de app: justo antes de que el navegador pueda descartar la pestaña), los
 * archivos que se cargaron después (pantallas que se abren con un toque).
 */
export function useGuardarParaSinSenal(): void {
  useEffect(() => {
    void guardarParaSinSenal(true)
    const alOcultarse = () => { if (document.visibilityState === 'hidden') void guardarParaSinSenal(false) }
    document.addEventListener('visibilitychange', alOcultarse)
    return () => document.removeEventListener('visibilitychange', alOcultarse)
  }, [])
}
