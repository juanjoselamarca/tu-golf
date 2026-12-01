'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { resultadoAlCerrarLaTarjeta } from '@/lib/torneo/match-en-la-copa'
import type { TorneoDeLaTarjetaEnElScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'

/**
 * La ronda se cerró en otro dispositivo (el servidor rechazó un envío con P0002): el marcador pasa al
 * resultado, igual que Finalizar cuando la encuentra cerrada. Con Finalizar en curso NO: Finalizar sigue
 * (historial e índice) y navega él; si se detiene (falló el historial, sin servidor), `finalizing` vuelve
 * a false y la redirección salta acá. En la ronda terminada está "Guardar en mi historial" para reintentar.
 * La tarjeta de un match de copa va a su match en la copa (LB-I), igual que Finalizar; salvo que la tarjeta propia
 * no haya entrado al historial (`historialPendiente`): entonces a la ronda terminada, donde se reintenta.
 * Navega UNA vez: el torneo puede pasar de la copia local al del servidor sin que se repita el push.
 */
export function useIrAlResultadoSiCerrada({ rondaCerrada, finalizing, codigo, torneo, historialPendiente = false }: {
  rondaCerrada: boolean
  finalizing: boolean
  codigo: string
  /** El torneo de la tarjeta (`useRondaGrupoData`); null/undefined = el resultado de la ronda. */
  torneo?: TorneoDeLaTarjetaEnElScorer | null
  /** `useFinalizeGrupo`: la tarjeta propia quedó fuera del historial en el último Finalizar. */
  historialPendiente?: boolean
}): void {
  const router = useRouter()
  const destino = resultadoAlCerrarLaTarjeta(codigo, torneo, { historialPendiente })
  const navegado = useRef(false)
  useEffect(() => {
    if (!rondaCerrada || finalizing || navegado.current) return
    navegado.current = true
    router.push(destino)
  }, [rondaCerrada, finalizing, router, destino])
}
