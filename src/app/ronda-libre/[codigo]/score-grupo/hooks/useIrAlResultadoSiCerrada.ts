'use client'

import { useEffect, useRef } from 'react'
import { useNavegarDelMotor, type NavegarDelMotor } from './navegar-del-motor'
import { createClient } from '@/lib/supabase'
import { destinoDeLaTarjetaDeTorneo, resultadoAlCerrarLaTarjeta } from '@/lib/torneo/match-en-la-copa'
import { tengoTarjetaPorGuardar } from '@/lib/data/ronda-libre-finalizar'
import {
  rondaConGolpesEnPantalla, type EquipoParaElHistorial, type RondaParaElHistorial,
} from '@/golf/ronda-libre/tarjeta-propia-por-guardar'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import type { TorneoDeLaTarjetaEnElScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'

/**
 * La ronda se cerró en otro dispositivo (el servidor rechazó un envío con P0002): el marcador pasa al
 * resultado, igual que Finalizar cuando la encuentra cerrada. Con Finalizar en curso NO: Finalizar sigue
 * (historial e índice) y navega él; si se detiene (falló el historial, sin servidor), `finalizing` vuelve
 * a false y la redirección salta acá. En la ronda terminada está "Guardar en mi historial" para reintentar.
 * La tarjeta de un torneo va a su en vivo (de una copa, a su match: LB-I), salvo que la propia esté fuera del historial: el
 * último Finalizar lo supo (`historialPendiente`) o, si la cerró otro (panel, cierre automático), se pregunta con el
 * predicado de siempre (`tengoTarjetaPorGuardar`) y los golpes EN PANTALLA, con plazo; falla o plazo = a la ronda
 * terminada, donde se guarda (Fable LB-I v2 P1-1). Los golpes en pantalla solo pueden sumar «por guardar»: el sesgo va
 * a la ronda terminada (lado seguro), aunque ahí el botón no aparezca si el servidor no alcanzó a tener esos golpes.
 * Mientras se pregunta (hasta el plazo): si arranca un Finalizar, no se navega (lo hace él; si se detiene, el efecto
 * vuelve a correr); si la pantalla se fue, tampoco.
 * Navega UNA vez: el torneo puede pasar de la copia local al del servidor sin que se repita el push.
 */
export function useIrAlResultadoSiCerrada({
  rondaCerrada, finalizing, codigo, torneo, historialPendiente = false, ronda = null, userId = null, scores = {}, equipos, navegar: navegarInyectado,
}: {
  /** Salida de la pantalla (`useNavegarDelMotor`). */
  navegar?: NavegarDelMotor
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
  const navegar = useNavegarDelMotor(navegarInyectado)
  const navegado = useRef(false)
  // Lo último en pantalla, para leerlo al momento del cierre sin re-disparar el efecto con cada golpe.
  const vivo = useRef({ torneo, historialPendiente, ronda, userId, scores, equipos, finalizing })
  useEffect(() => { vivo.current = { torneo, historialPendiente, ronda, userId, scores, equipos, finalizing } })
  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => { montado.current = false }
  }, [])
  useEffect(() => {
    if (!rondaCerrada || finalizing || navegado.current) return
    navegado.current = true
    const v = vivo.current
    // El torneo se lee al navegar (no al empezar a preguntar): pudo llegar del servidor durante la espera.
    const irA = (pendiente: boolean) => navegar(resultadoAlCerrarLaTarjeta(codigo, vivo.current.torneo, { historialPendiente: pendiente }), { motivo: 'ronda_cerrada' })
    // Sin torneo (va a la ronda terminada de todos modos), o ya se sabe que está pendiente: no se pregunta nada. Todo
    // destino de torneo (copa o en vivo) pasa por la pregunta: fuera de la ronda terminada no hay «Guardar en mi
    // historial» (Fable #1000 P1-2).
    if (v.historialPendiente || !destinoDeLaTarjetaDeTorneo(v.torneo)) { irA(v.historialPendiente); return }
    if (!v.ronda) { irA(true); return }
    const enPantalla = rondaConGolpesEnPantalla(v.ronda, v.scores)
    void conTimeout(tengoTarjetaPorGuardar(createClient(), enPantalla, v.userId, v.equipos), PLAZO_CARGA_SCORER_MS)
      .catch(() => true)
      .then(pendiente => {
        if (!montado.current) return
        // Arrancó un Finalizar durante la espera: navega él; si se detiene, este efecto vuelve a correr.
        if (vivo.current.finalizing) { navegado.current = false; return }
        irA(pendiente)
      })
  }, [rondaCerrada, finalizing, navegar, codigo])
}
