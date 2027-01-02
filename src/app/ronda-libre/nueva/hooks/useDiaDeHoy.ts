'use client'

import { useEffect, useState } from 'react'
import { fechaLocal } from './fecha-de-la-ronda'

/**
 * El día de hoy («2026-12-30»), al día: con la app guardada abierta de una noche a la mañana, se corrige al volver a ella. No
 * cambia con la pantalla a la vista: quien arma a las 23:58 la ronda de ese día no la ve pasar al siguiente.
 */
export function useDiaDeHoy(): string {
  const [hoy, setHoy] = useState(() => fechaLocal(new Date()))
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === 'visible') setHoy(fechaLocal(new Date())) }
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('pageshow', alVolver)
    return () => {
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('pageshow', alVolver)
    }
  }, [])
  return hoy
}
