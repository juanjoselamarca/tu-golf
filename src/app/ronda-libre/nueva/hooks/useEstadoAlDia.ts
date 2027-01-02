'use client'

import { useCallback, useRef, useState, type SetStateAction } from 'react'

/**
 * `useState` que además dice su valor AL INSTANTE (`leer`), no el del último render. Sirve cuando una acción necesita
 * lo que dejó otra del mismo manejador: con el valor del cierre, la segunda pisaría a la primera.
 *
 * `leer` es para manejadores: durante el render se usa el valor.
 */
export function useEstadoAlDia<T>(inicial: T) {
  const [valor, setValor] = useState<T>(inicial)
  const ultimo = useRef<T>(inicial)
  const poner = useCallback((siguiente: SetStateAction<T>) => {
    ultimo.current = typeof siguiente === 'function' ? (siguiente as (previo: T) => T)(ultimo.current) : siguiente
    setValor(ultimo.current)
  }, [])
  const leer = useCallback(() => ultimo.current, [])
  return [valor, poner, leer] as const
}
