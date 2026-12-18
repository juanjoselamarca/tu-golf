'use client'

import { useCallback, useState } from 'react'
import type { TeeAConfirmar } from '@/golf/courses/tee-sugerido'

/** Cuántos PATCH van a la vez: rápido con 50 inscritos sin abrir 50 conexiones desde un teléfono en la cancha. */
export const CONFIRMACIONES_EN_PARALELO = 4

/**
 * Guarda cada tee sugerido por el camino de siempre (`assignTee`: PATCH del inscrito, el mismo que el chip del tee).
 * Si alguno falla, los demás quedan guardados y el botón vuelve con los que faltan: confirmar otra vez reintenta
 * solo esos. Devuelve cuántos fallaron.
 */
export async function confirmarTees(
  lista: ReadonlyArray<TeeAConfirmar>,
  guardar: (t: TeeAConfirmar) => Promise<void>,
  enParalelo = CONFIRMACIONES_EN_PARALELO,
): Promise<number> {
  let siguiente = 0
  let fallidos = 0
  const trabajador = async () => {
    while (siguiente < lista.length) {
      const t = lista[siguiente++]
      try { await guardar(t) } catch { fallidos++ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(enParalelo, lista.length) }, trabajador))
  return fallidos
}

export function useConfirmarTeesSugeridos(guardar: (t: TeeAConfirmar) => Promise<void>) {
  const [confirmando, setConfirmando] = useState(false)
  const [fallidos, setFallidos] = useState(0)
  const confirmar = useCallback(async (lista: ReadonlyArray<TeeAConfirmar>) => {
    if (lista.length === 0) return
    setConfirmando(true)
    setFallidos(0)
    try { setFallidos(await confirmarTees(lista, guardar)) } finally { setConfirmando(false) }
  }, [guardar])
  return { confirmar, confirmando, fallidos }
}
