'use client'

// Hándicaps del scorer individual: con qué puntúa cada jugador (`playerHcp`), qué HCP se le muestra (`hcpAMostrar`) y
// si el neto no se pudo armar en este teléfono (`netoNoDisponible`). Lo carga `useRondaScoreData` con la ronda ya leída.
//
// Sin sesión, `profiles` no es legible: el jugador cuyo índice vive en su perfil quedaría con 0 y su neto (o el match)
// saldría como gross. Ahí se toman los derivados de la respuesta pública `/live`, que sí leyó el perfil en el servidor
// (`handicapsPublicosDelScorer`; decisión de Juanjo 28-dic: el espectador ve todo, y quien anota sin cuenta también).
// Solo si esa lectura no sale, el scorer queda en bruto con aviso de error, sin pedir cuenta, y la relee con espera
// creciente; nunca puntúa con 0.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RondaLibre } from '@/types/ronda'
import { faltaIndiceDePerfil } from '@/golf/ronda-libre/permisos'
import {
  resolverHandicapsDelScorer,
  handicapsPublicosDelScorer,
  esperaParaReleerLaEscala,
  type HandicapsPublicosDelScorer,
} from '@/lib/data/ronda-libre-scorer'
import type { HcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { LecturaFallidaError } from '@/lib/red/lectura-fallida'
import { crearRelecturaConEspera, type RelecturaConEspera } from '@/lib/red/relectura-con-espera'
import { captureError } from '@/lib/error-tracking'
import { createClient } from '@/lib/supabase'

/** Antes de cargar no hay HCP que mostrar. */
const sinHcpAMostrar: HcpAMostrar = () => null

export interface HandicapsDelScorerEstado {
  /** Course handicap con que PUNTÚA cada jugador. */
  playerHcp: Record<string, number>
  setPlayerHcp: React.Dispatch<React.SetStateAction<Record<string, number>>>
  /** HCP a MOSTRAR por jugador (18h, no para scoring); `null` si no se sabe (#511). */
  hcpAMostrar: HcpAMostrar
  /** El neto no se pudo armar en este teléfono: el scorer muestra la clasificación bruta con aviso de error. */
  netoNoDisponible: boolean
  /** Resuelve los hándicaps de `r` (y arma las relecturas que hagan falta). Una carga nueva anula la anterior. */
  cargar: (supabase: SupabaseClient, r: RondaLibre, finalParTotal: number, conSesion: boolean) => Promise<void>
  /** Anula la carga en curso y sus relecturas (desmontaje o recarga). */
  cancelar: () => void
}

export function useHandicapsDelScorer(): HandicapsDelScorerEstado {
  const [playerHcp, setPlayerHcp] = useState<Record<string, number>>({})
  const [hcpAMostrar, setHcpAMostrar] = useState<HcpAMostrar>(() => sinHcpAMostrar)
  const [netoNoDisponible, setNetoNoDisponible] = useState(false)
  /** Sube con cada carga o cancelación: un resultado de una generación vieja no se aplica. */
  const generacionRef = useRef(0)
  const relecturasRef = useRef<RelecturaConEspera[]>([])

  const cancelar = useCallback(() => {
    generacionRef.current += 1
    for (const r of relecturasRef.current) r.cancelar()
    relecturasRef.current = []
  }, [])

  // Agotadas las esperas (teléfono sin red o en el bolsillo), las relecturas vuelven a empezar al volver la señal o la
  // pantalla (Fable #1031, 3ª vuelta).
  useEffect(() => {
    const rearmar = () => {
      if (document.visibilityState === 'hidden') return
      for (const r of relecturasRef.current) r.rearmar()
    }
    window.addEventListener('online', rearmar)
    document.addEventListener('visibilitychange', rearmar)
    return () => {
      window.removeEventListener('online', rearmar)
      document.removeEventListener('visibilitychange', rearmar)
      cancelar()
    }
  }, [cancelar])

  const cargar = useCallback(async (supabase: SupabaseClient, r: RondaLibre, finalParTotal: number, conSesion: boolean) => {
    cancelar()
    const generacion = generacionRef.current
    const vigente = () => generacion === generacionRef.current
    const armar = (leer: () => Promise<boolean>) => {
      const relectura = crearRelecturaConEspera({ espera: esperaParaReleerLaEscala, leer })
      relecturasRef.current.push(relectura)
      relectura.iniciar()
    }
    const leerIndices = (c: SupabaseClient) => (conSesion ? leerIndicesDelCliente(c) : null)
    const faltaIndice = faltaIndiceDePerfil(r, conSesion)
    /** Ya se aplicaron los derivados de `/live`: mandan sobre lo local, también sobre una relectura de la escala. */
    let conPublicos = false
    const aplicarPublicos = (pub: HandicapsPublicosDelScorer): boolean => {
      if (!pub) return false
      conPublicos = true
      setPlayerHcp(pub.hcpMap)
      setHcpAMostrar(() => pub.hcpAMostrar)
      setNetoNoDisponible(false)
      return true
    }

    // En paralelo: la lectura pública no suma su plazo al de abrir el scorer.
    const publicosP = faltaIndice ? handicapsPublicosDelScorer(r) : null
    const h = await resolverHandicapsDelScorer(supabase, r, finalParTotal, leerIndices(supabase))
    if (!vigente()) return
    if (publicosP && aplicarPublicos(await publicosP)) return
    if (!vigente()) return

    // Lo de este teléfono: el neto completo con sesión, o el bruto con aviso mientras no lleguen los de `/live`.
    setNetoNoDisponible(faltaIndice)
    setPlayerHcp(h.hcpMap)
    setHcpAMostrar(() => h.hcpAMostrar)
    if (faltaIndice) armar(async () => vigente() && !aplicarPublicos(await handicapsPublicosDelScorer(r)) && vigente())

    // Copa de 9 hoyos sin poder leer la escala del HCP visible (`escalaDelHcpLeida`): el scorer ya abrió con la de 18;
    // solo el HCP a mostrar se relee, sin volver a cargar la tarjeta (no toca golpes, hoyo ni jugador elegido). Solo si
    // la falla fue de señal (`escalaReintentable`), con espera creciente y tope (`esperaParaReleerLaEscala`).
    if (!h.escalaDelHcpLeida && h.escalaReintentable) {
      armar(async () => {
        const c = createClient()
        try {
          const otra = await resolverHandicapsDelScorer(c, r, finalParTotal, leerIndices(c))
          if (!vigente() || conPublicos) return false
          setHcpAMostrar(() => otra.hcpAMostrar)
          return !otra.escalaDelHcpLeida && otra.escalaReintentable
        } catch (e) {
          if (!vigente()) return false
          const deSenal = e instanceof LecturaFallidaError && e.deSenal
          if (!deSenal) void captureError(e, { context: 'score.releerHcpAMostrar', level: 'warning', meta: { rondaId: r.id } })
          return deSenal
        }
      })
    }
  }, [cancelar])

  return { playerHcp, setPlayerHcp, hcpAMostrar, netoNoDisponible, cargar, cancelar }
}
