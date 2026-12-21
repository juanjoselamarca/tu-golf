'use client'

import { useCallback, useState } from 'react'

/**
 * Si la pantalla «Matches» (pantalla 7) está abierta. Cuando la propuesta se va (otro teléfono armó los matches, se
 * reabrió la inscripción) la pantalla se cierra y queda cerrada: no puede reaparecer sola cuando vuelva una propuesta.
 */
export function useVerLaPropuesta(hayPropuesta: boolean) {
  const [ver, setVer] = useState(false)
  // Se ajusta en el render (no en un efecto: react-hooks/set-state-in-effect), como recomienda React para un estado
  // que depende de una prop.
  if (!hayPropuesta && ver) setVer(false)
  const abrir = useCallback(() => setVer(true), [])
  const cerrar = useCallback(() => setVer(false), [])
  return { ver: ver && hayPropuesta, abrir, cerrar }
}
