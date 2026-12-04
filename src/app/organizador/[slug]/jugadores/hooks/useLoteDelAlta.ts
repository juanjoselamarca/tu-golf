'use client'

import { useState } from 'react'

/**
 * La lista pegada en «Varios» y el resultado del último lote. Vive en el panel y no en el formulario: la hoja «Agregar
 * jugador» desmonta su contenido al cerrarse (tocar fuera, deslizar hacia abajo), y una lista de 20 nombres pegada
 * con esfuerzo no puede perderse por un toque de más.
 */
export function useLoteDelAlta() {
  const [texto, setTexto] = useState('')
  const [resultado, setResultado] = useState<{ added: number; total: number } | null>(null)
  return { texto, setTexto, resultado, setResultado }
}

export type LoteDelAlta = ReturnType<typeof useLoteDelAlta>
