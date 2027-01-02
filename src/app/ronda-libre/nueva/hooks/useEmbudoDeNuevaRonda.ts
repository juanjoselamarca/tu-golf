'use client'

import { useCallback, useEffect, useRef } from 'react'
import { trackEvent } from '@/lib/analytics'
import { captureError } from '@/lib/error-tracking'
import { idDeDispositivo } from '@/lib/red/orden-guardado'
import { createClient } from '@/lib/supabase'
import {
  avanzarEmbudo,
  datosParaRondaCreada,
  embudoNuevo,
  type DatosDelEmbudo,
  type EstadoDelEmbudo,
  type EventoDelEmbudo,
  type FotoDeLaPantalla,
} from './embudo-de-nueva-ronda'

/**
 * Mide el embudo de «Nueva ronda» (`embudo-de-nueva-ronda`). Solo registra: no cambia estado, no provoca renders,
 * nadie lo espera y un fallo suyo nunca llega a la pantalla.
 *
 * La visita vive en refs: un re-render, o el doble montaje de StrictMode, no repite eventos ni cambia el `visita_id`.
 */
export function useEmbudoDeNuevaRonda({ userId, variante, lista, tieneRecientes, hayCancha, hayOtroJugador, enPaso2 }:
  Omit<FotoDeLaPantalla, 'canchaPrecargada'> & { userId: string | null }): {
  /** La pantalla puso la cancha sola al abrir. Se llama al ponerla, antes de que se vea, y solo si de verdad queda una cancha puesta. */
  marcarCanchaPrecargada: () => void
  /** Visita y segundos hasta ahora, para sumarlos a `ronda_creada`. */
  datosDelEmbudo: () => DatosDelEmbudo
} {
  const estado = useRef<EstadoDelEmbudo | null>(null)
  const precargada = useRef(false)
  // Con mala señal la pantalla queda usable antes de saber quién es: lo que pasó espera acá, con sus tiempos reales.
  const pendientes = useRef<EventoDelEmbudo[]>([])

  useEffect(() => {
    try {
      const paso = avanzarEmbudo(
        estado.current ?? embudoNuevo(idDeDispositivo(globalThis.crypto), Date.now()),
        { variante, lista, tieneRecientes, hayCancha, canchaPrecargada: precargada.current, hayOtroJugador, enPaso2 },
        Date.now(),
      )
      estado.current = paso.estado
      pendientes.current.push(...paso.eventos)
      if (!userId || pendientes.current.length === 0) return

      // Se vacía antes de enviar: si el envío falla, el evento se pierde, pero nunca se duplica.
      const porEnviar = pendientes.current
      pendientes.current = []
      const supabase = createClient()
      for (const evento of porEnviar) void trackEvent(supabase, userId, evento.nombre, evento.datos)
    } catch (err) {
      void captureError(err, { context: 'ronda-libre.nueva.embudo' })
    }
  }, [userId, variante, lista, tieneRecientes, hayCancha, hayOtroJugador, enPaso2])

  const marcarCanchaPrecargada = useCallback(() => { precargada.current = true }, [])
  const datosDelEmbudo = useCallback(() => datosParaRondaCreada(estado.current ?? embudoNuevo(null, Date.now()), Date.now()), [])

  return { marcarCanchaPrecargada, datosDelEmbudo }
}
