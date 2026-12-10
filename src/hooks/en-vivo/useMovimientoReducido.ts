'use client'

/**
 * src/hooks/en-vivo/useMovimientoReducido.ts
 *
 * El teléfono pide movimiento reducido (`prefers-reduced-motion: reduce`). Se sigue en vivo (el ajuste puede
 * cambiar con la pantalla abierta). En el servidor y sin `matchMedia`: false (el CSS igual apaga lo que se mueve).
 */

import { useSyncExternalStore } from 'react'

const CONSULTA = '(prefers-reduced-motion: reduce)'

function suscribir(avisar: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mq = window.matchMedia(CONSULTA)
  mq.addEventListener?.('change', avisar)
  return () => mq.removeEventListener?.('change', avisar)
}

/** Lectura directa (fuera de React): lo usan los efectos que deciden si arrancar una animación. */
export function movimientoReducido(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(CONSULTA).matches
}

export function useMovimientoReducido(): boolean {
  return useSyncExternalStore(suscribir, movimientoReducido, () => false)
}
