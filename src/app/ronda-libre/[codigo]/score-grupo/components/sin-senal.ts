'use client'

import { useSyncExternalStore } from 'react'
import type { ConexionScorer } from '../hooks/useRondaGrupoData'

/**
 * FUENTE ÚNICA de «sin señal» en el scorer de grupo, la salida y «Elige tu equipo»: de verdad falta la red. Vale si
 * el teléfono dice que no tiene red (`navigator.onLine`, aunque todavía no haya fallado un envío) o si un envío falló
 * por red (`conexion === 'sin_conexion'`). Golpes pendientes CON red no son «sin señal»: son «sin enviar» (el ícono
 * lo dice distinto: no se culpa a la señal de lo que no es). Antes la franja usaba `conexion || pendienteDeEnvio` y
 * el ícono solo `pendienteDeEnvio`: sin red y sin pendientes uno avisaba y el otro no (simulación LB Open 8-dic).
 */
export function faltaSenal(conexion: ConexionScorer, sinRed: boolean): boolean {
  return sinRed || conexion === 'sin_conexion'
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
