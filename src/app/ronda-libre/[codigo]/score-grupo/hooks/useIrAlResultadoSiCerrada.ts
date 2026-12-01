'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { destinoDeLaTarjetaEnLaCopa, resultadoAlCerrarLaTarjeta } from '@/lib/torneo/match-en-la-copa'
import { rondaConGolpesEnPantalla, tengoTarjetaPorGuardar, type EquipoParaElHistorial, type RondaParaElHistorial } from '@/lib/data/ronda-libre-finalizar'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import type { TorneoDeLaTarjetaEnElScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'

/**
 * La ronda se cerró en otro dispositivo (el servidor rechazó un envío con P0002): el marcador pasa al
 * resultado, igual que Finalizar cuando la encuentra cerrada. Con Finalizar en curso NO: Finalizar sigue
 * (historial e índice) y navega él; si se detiene (falló el historial, sin servidor), `finalizing` vuelve
 * a false y la redirección salta acá. En la ronda terminada está "Guardar en mi historial" para reintentar.
 * La tarjeta de un match de copa va a su match en la copa (LB-I), salvo que la propia esté fuera del historial: el
 * último Finalizar lo supo (`historialPendiente`) o, si la cerró otro (panel, cierre automático), se pregunta con el
 * predicado de siempre (`tengoTarjetaPorGuardar`) y los golpes EN PANTALLA, con plazo; falla o plazo = a la ronda
 * terminada, donde se guarda (Fable LB-I v2 P1-1).
 * Navega UNA vez: el torneo puede pasar de la copia local al del servidor sin que se repita el push.
 */
export function useIrAlResultadoSiCerrada({
  rondaCerrada, finalizing, codigo, torneo, historialPendiente = false, ronda = null, userId = null, scores = {}, equipos,
}: {
  rondaCerrada: boolean
  finalizing: boolean
  codigo: string
  /** El torneo de la tarjeta (`useRondaGrupoData`); null/undefined = el resultado de la ronda. */
  torneo?: TorneoDeLaTarjetaEnElScorer | null
  /** `useFinalizeGrupo`: la tarjeta propia quedó fuera del historial en el último Finalizar. */
  historialPendiente?: boolean
  /** La ronda cargada, quien anota, los golpes en pantalla y los equipos de este celular: para la tarjeta por guardar. */
  ronda?: (RondaParaElHistorial & { id: string }) | null
  userId?: string | null
  scores?: Readonly<Record<string, Readonly<Record<number, number>> | undefined>>
  equipos?: readonly EquipoParaElHistorial[]
}): void {
  const router = useRouter()
  const navegado = useRef(false)
  // Lo último en pantalla, para leerlo al momento del cierre sin re-disparar el efecto con cada golpe.
  const vivo = useRef({ torneo, historialPendiente, ronda, userId, scores, equipos })
  useEffect(() => { vivo.current = { torneo, historialPendiente, ronda, userId, scores, equipos } })
  useEffect(() => {
    if (!rondaCerrada || finalizing || navegado.current) return
    navegado.current = true
    const v = vivo.current
    const irA = (pendiente: boolean) => router.push(resultadoAlCerrarLaTarjeta(codigo, v.torneo, { historialPendiente: pendiente }))
    // Sin copa, o ya se sabe que está pendiente: no se pregunta nada.
    if (v.historialPendiente || !destinoDeLaTarjetaEnLaCopa(v.torneo)) { irA(v.historialPendiente); return }
    if (!v.ronda) { irA(true); return }
    const enPantalla = rondaConGolpesEnPantalla(v.ronda, v.scores)
    void conTimeout(tengoTarjetaPorGuardar(createClient(), enPantalla, v.userId, v.equipos), PLAZO_CARGA_SCORER_MS)
      .catch(() => true)
      .then(irA)
  }, [rondaCerrada, finalizing, router, codigo])
}
