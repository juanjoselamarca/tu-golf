'use client'

import { useSyncExternalStore } from 'react'
import type { ConexionScorer } from '../hooks/useRondaGrupoData'

/**
 * FUENTE ÚNICA de «sin señal» en el scorer de grupo y de la salida: el servidor no tiene (o no va a tener al tiro) lo
 * que se anota en este teléfono. Vale si quedan golpes sin subir (`pendienteDeEnvio`), si un envío falló por red
 * (`conexion === 'sin_conexion'`) o si el teléfono dice que no tiene red (`navigator.onLine`), aunque todavía no haya
 * fallado un envío. Antes la franja usaba `conexion || pendienteDeEnvio` y el ícono solo `pendienteDeEnvio`: sin red
 * y sin pendientes uno decía «sin conexión» y el otro nada (simulación LB Open 8-dic).
 */
export function sinSenal(t: { conexion: ConexionScorer; pendienteDeEnvio: boolean }, sinRed: boolean): boolean {
  return t.pendienteDeEnvio || sinRed || t.conexion === 'sin_conexion'
}

function suscribirRed(oyente: () => void) {
  window.addEventListener('online', oyente)
  window.addEventListener('offline', oyente)
  return () => {
    window.removeEventListener('online', oyente)
    window.removeEventListener('offline', oyente)
  }
}

/** El teléfono dice que no tiene red (`navigator.onLine`); en el servidor, nunca. */
export function useSinRed(): boolean {
  return useSyncExternalStore(suscribirRed, () => !navigator.onLine, () => false)
}
