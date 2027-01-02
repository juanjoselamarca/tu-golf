'use client'

import { useEffect, useRef } from 'react'

/** Al agregar un campo a la lista, el foco va al último: con una mano, el teclado queda abierto donde se escribe. */
export function useFocoAlAgregar(cuantos: number) {
  const campos = useRef<Array<HTMLInputElement | null>>([])
  const antes = useRef(cuantos)
  useEffect(() => {
    if (cuantos > antes.current) campos.current[cuantos - 1]?.focus()
    antes.current = cuantos
  }, [cuantos])
  return (i: number) => (el: HTMLInputElement | null) => { campos.current[i] = el }
}
