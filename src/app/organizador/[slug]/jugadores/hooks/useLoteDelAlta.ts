'use client'

import { useState } from 'react'
import type { LineaFallida } from './listaPegada'

/** El resultado del último lote: cuántos entraron de cuántos, y los que no, cada uno con su motivo. */
export interface ResultadoDelLote {
  added: number
  total: number
  fallidas: LineaFallida[]
  /** Vinieron de otro torneo: los que no entraron no quedan escritos en la lista, se vuelven a ofrecer. */
  traidos?: boolean
}

/**
 * La lista pegada en «Varios», el resultado del último lote y si hay uno en curso. Vive en el panel y no en el
 * formulario: la hoja «Agregar jugador» desmonta su contenido al cerrarse (tocar fuera, deslizar hacia abajo), y
 * una lista de 20 nombres pegada con esfuerzo no puede perderse por un toque de más. `agregando` también vive acá:
 * si viviera en el formulario, cerrar y reabrir la hoja a mitad de un lote dejaba el botón activo y un segundo
 * toque lanzaba la misma lista otra vez (el servidor no deduplica invitados por nombre).
 */
export function useLoteDelAlta() {
  const [texto, setTexto] = useState('')
  const [resultado, setResultado] = useState<ResultadoDelLote | null>(null)
  const [agregando, setAgregando] = useState(false)
  return { texto, setTexto, resultado, setResultado, agregando, setAgregando }
}

export type LoteDelAlta = ReturnType<typeof useLoteDelAlta>
