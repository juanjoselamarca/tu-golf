'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { resultadoAlCerrarLaTarjeta } from '@/lib/torneo/match-en-la-copa'
import type { TorneoDeLaTarjetaEnElScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'

/**
 * La ronda se cerró en otro dispositivo (el servidor rechazó un envío con P0002): el marcador pasa al
 * resultado, igual que Finalizar cuando la encuentra cerrada. Con Finalizar en curso NO: Finalizar sigue
 * (historial e índice) y navega él; si se detiene (falló el historial, sin servidor), `finalizing` vuelve
 * a false y la redirección salta acá. En la ronda terminada está "Guardar en mi historial" para reintentar.
 * La tarjeta de un match de copa va a su match en la copa (LB-I), igual que Finalizar.
 */
export function useIrAlResultadoSiCerrada({ rondaCerrada, finalizing, codigo, torneo }: {
  rondaCerrada: boolean
  finalizing: boolean
  codigo: string
  /** El torneo de la tarjeta (`useRondaGrupoData`); null/undefined = el resultado de la ronda. */
  torneo?: TorneoDeLaTarjetaEnElScorer | null
}): void {
  const router = useRouter()
  const destino = resultadoAlCerrarLaTarjeta(codigo, torneo)
  useEffect(() => {
    if (rondaCerrada && !finalizing) router.push(destino)
  }, [rondaCerrada, finalizing, router, destino])
}
