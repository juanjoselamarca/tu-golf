'use client'

import { useEffect, useEffectEvent, useRef } from 'react'
import { triggerRoundUpdatePush } from '@/lib/round-notifications'

/**
 * Pide el resumen del hoyo para quienes siguen la ronda al dejar un hoyo hacia adelante («Siguiente», deslizar o tocar
 * un hoyo posterior), después de que lo pendiente llega al servidor. Decide el servidor (`pushRoundUpdate`): avisa
 * solo si todo el grupo (en scramble y foursome, un equipo) cerró un hoyo más que el último avisado, así que un par en
 * gris (no guardado) no da resumen y el celular que completa el hoyo es el que lo manda. Abrir el scorer o volver a un hoyo anterior no pide nada.
 * Si al dejar el hoyo lo pendiente no llegó (sin señal), se pide otra vez cuando llega.
 */
export function useResumenAlDejarElHoyo(input: {
  codigo: string
  /** Tarjeta cargada y en juego: fuera de eso el hoyo se mueve solo (carga, elegir jugador) y no se pide nada. */
  activo: boolean
  currentHoleIdx: number
  /** Envía lo pendiente y espera lo que esté en vuelo. */
  enviarPendiente: () => Promise<unknown>
  /** Un jugador de la ronda: con él un invitado sin cuenta prueba que anota en la ronda. */
  jugadorId: string | null | undefined
  /** Hay guardados que no llegaron al servidor (sin señal, reintentos agotados). */
  sinEnviar: boolean
}): void {
  const { activo, currentHoleIdx, sinEnviar } = input
  const anteriorRef = useRef<number | null>(null)
  const sinEnviarRef = useRef(sinEnviar)

  const pedirResumen = useEffectEvent(() => {
    const { codigo, enviarPendiente, jugadorId } = input
    const pedir = () => triggerRoundUpdatePush(codigo, { jugadorId: jugadorId ?? undefined })
    void enviarPendiente().then(pedir, pedir)
  })

  useEffect(() => {
    if (!activo || currentHoleIdx < 0) { anteriorRef.current = null; return }
    const anterior = anteriorRef.current
    anteriorRef.current = currentHoleIdx
    if (anterior !== null && currentHoleIdx > anterior) pedirResumen()
  }, [activo, currentHoleIdx])

  // El servidor saltó el resumen porque el hoyo no había llegado: sin volver a pedirlo, salía recién al dejar el próximo.
  useEffect(() => {
    const habiaSinEnviar = sinEnviarRef.current
    sinEnviarRef.current = sinEnviar
    if (activo && habiaSinEnviar && !sinEnviar) pedirResumen()
  }, [activo, sinEnviar])
}
