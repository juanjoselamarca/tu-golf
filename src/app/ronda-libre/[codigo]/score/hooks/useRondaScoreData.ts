'use client'

import { useEffect, useState } from 'react'
import { esRondaCerrada } from '@/lib/data/ronda-libre-estado'
import { sesionDelScorer } from '@/lib/auth/sesion-del-scorer'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import type { RondaLibre, HoleData } from '@/types/ronda'
import { isTeamFormat } from '@/golf/formats'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { anotaLaRonda } from '@/golf/ronda-libre/permisos'
import { hoyoParaRetomar, hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import {
  fetchRondaLibreParaScorer,
  cargarHoyosDelScorer,
  resolverHandicapsDelScorer,
  tarjetasDesdeLaRonda,
  MENSAJE_SCORER_SIN_CONEXION,
  REINTENTO_CARGA_MS,
  PLAZO_CARGA_SCORER_MS,
  esperaParaReleerLaEscala,
} from '@/lib/data/ronda-libre-scorer'
import { LecturaFallidaError } from '@/lib/red/lectura-fallida'
import { crearRelecturaConEspera, type RelecturaConEspera } from '@/lib/red/relectura-con-espera'
import { conTimeout } from '@/lib/red/con-timeout'
import { fetchTorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { destinoDeLaTarjetaEnLaCopa } from '@/lib/torneo/match-en-la-copa'
import { destinoDeLaRondaCerrada } from './useTerminarEnLaCopa'
import type { HcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { loadScores as lsLoad } from '@/lib/ronda/score-storage'
import { leerRespaldoPendiente } from '@/lib/ronda/respaldo-local'
import { limpiarCopiaLocalDeRonda } from '@/lib/ronda/score-storage'
import { captureError } from '@/lib/error-tracking'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { netoNoDisponibleSinSesion } from '@/golf/ronda-libre/permisos'

export interface RondaScoreData {
  ronda: RondaLibre | null
  setRonda: React.Dispatch<React.SetStateAction<RondaLibre | null>>
  scores: Record<string, Record<number, number>>
  setScores: React.Dispatch<React.SetStateAction<Record<string, Record<number, number>>>>
  parMap: Record<number, number>
  setParMap: React.Dispatch<React.SetStateAction<Record<number, number>>>
  holeDataMap: Record<number, HoleData>
  setHoleDataMap: React.Dispatch<React.SetStateAction<Record<number, HoleData>>>
  playerHcp: Record<string, number>
  setPlayerHcp: React.Dispatch<React.SetStateAction<Record<string, number>>>
  /** HCP a MOSTRAR por jugador (18h, no para scoring); `null` si no hay índice (#511). */
  hcpAMostrar: HcpAMostrar
  activeJugadorId: string | null
  setActiveJugadorId: React.Dispatch<React.SetStateAction<string | null>>
  selectedPlayer: string | null
  setSelectedPlayer: React.Dispatch<React.SetStateAction<string | null>>
  currentHole: number
  setCurrentHole: React.Dispatch<React.SetStateAction<number>>
  loading: boolean
  loadError: string | null
  adminRedirectMsg: string | null
  /** Usuario autenticado que abrió el scorer (`null` si no hay sesión). */
  authUserId: string | null
  /** Ronda neto sin sesión con jugadores cuyo índice está en su perfil (#511): el
   *  neto no se puede calcular aquí → el scorer muestra la clasificación bruta. */
  netoNoDisponible: boolean
}

/**
 * Carga de la ronda para el scorer INDIVIDUAL: la ronda, las tarjetas (BD +
 * respaldo local), par/SI/yardaje por hoyo y course handicap por jugador —
 * todo por la capa de datos `@/lib/data/ronda-libre-scorer` (compartida con
 * el scorer de grupo). Acá quedan las decisiones propias de esta pantalla:
 * a quién redirigir (ronda cerrada, demo, formato por equipos, admin mode) y
 * qué jugador queda seleccionado.
 */

/** Antes de cargar no hay HCP que mostrar. */
const sinHcpAMostrar: HcpAMostrar = () => null

export function useRondaScoreData(codigo: string, jugadorParam: string | null): RondaScoreData {
  const router = useRouter()

  const [ronda, setRonda] = useState<RondaLibre | null>(null)
  const [loading, setLoading] = useState(true)
  const [netoNoDisponible, setNetoNoDisponible] = useState(false)
  const [activeJugadorId, setActiveJugadorId] = useState<string | null>(null)
  const [currentHole, setCurrentHole] = useState(1)
  const [scores, setScores] = useState<Record<string, Record<number, number>>>({})
  const [parMap, setParMap] = useState<Record<number, number>>({})
  const [holeDataMap, setHoleDataMap] = useState<Record<number, HoleData>>({})
  const [playerHcp, setPlayerHcp] = useState<Record<string, number>>({})
  const [hcpAMostrar, setHcpAMostrar] = useState<HcpAMostrar>(() => sinHcpAMostrar)
  const [adminRedirectMsg, setAdminRedirectMsg] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  /** Sube para reintentar la carga cuando el servidor no respondió (caída 04-oct). */
  const [intento, setIntento] = useState(0)
  const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null)
  const [authUserId, setAuthUserId] = useState<string | null>(null)

  /* ── Load ronda ── */
  useEffect(() => {
    let reintento: ReturnType<typeof setTimeout> | undefined
    let relectura: RelecturaConEspera | null = null
    let vigente = true
    // Copa de 9 hoyos sin poder leer la escala del HCP visible (`escalaDelHcpLeida`): el scorer ya abrió con la de 18;
    // solo el HCP a mostrar se relee, sin volver a cargar la tarjeta (no toca golpes, hoyo ni jugador elegido).
    // Solo si la falla fue de señal (`escalaReintentable`), con espera creciente y tope (`esperaParaReleerLaEscala`).
    // Agotadas las esperas (teléfono sin red o en el bolsillo), vuelve a empezar al volver la señal o la pantalla
    // (`online`, `visibilitychange`; Fable #1031, 3ª vuelta).
    const releerHcpAMostrar = (r: RondaLibre, finalParTotal: number, conSesion: boolean) => {
      // Desmontado: el cleanup ya corrió y no cancelaría una relectura armada después (Fable #1043).
      if (!vigente) return
      relectura?.cancelar()
      relectura = crearRelecturaConEspera({
        espera: esperaParaReleerLaEscala,
        leer: async () => {
          const supabase = createClient()
          try {
            const h = await resolverHandicapsDelScorer(supabase, r, finalParTotal, conSesion ? leerIndicesDelCliente(supabase) : null)
            if (!vigente) return false
            setHcpAMostrar(() => h.hcpAMostrar)
            return !h.escalaDelHcpLeida && h.escalaReintentable
          } catch (e) {
            if (!vigente) return false
            const deSenal = e instanceof LecturaFallidaError && e.deSenal
            if (!deSenal) void captureError(e, { context: 'score.releerHcpAMostrar', level: 'warning', meta: { rondaId: r.id } })
            return deSenal
          }
        },
      })
      relectura.iniciar()
    }
    const rearmarRelectura = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      relectura?.rearmar()
    }
    window.addEventListener('online', rearmarRelectura)
    document.addEventListener('visibilitychange', rearmarRelectura)
    const load = async () => {
      try {
      const supabase = createClient()
      // Caída del 04-oct-2026: un timeout devolvía "no existe" y el scorer mandaba
      // al jugador al dashboard. Sin servidor: pantalla de espera que reintenta sola.
      const sinConexion = () => {
        setLoadError(MENSAJE_SCORER_SIN_CONEXION)
        setLoading(false)
        reintento = setTimeout(() => setIntento(i => i + 1), REINTENTO_CARGA_MS)
      }
      const carga = await fetchRondaLibreParaScorer(supabase, codigo)
      // Ronda borrada (PGRST116, confirmado por el servidor): sus copias locales ya no tienen dónde
      // subirse; si quedaran, el banner "Sincronizando…" seguiría en toda la app.
      if (carga.estado === 'no_existe') { limpiarCopiaLocalDeRonda(codigo); router.push('/dashboard'); return }
      if (carga.estado === 'sin_conexion') { sinConexion(); return }
      const r = carga.ronda
      // Quién anota: la sesión del teléfono, no el servidor de login (puede estar caído).
      const sesion = await sesionDelScorer(supabase)
      if (sesion.estado === 'sin_conexion') { sinConexion(); return }
      const authUser = sesion.estado === 'ok' ? { id: sesion.userId } : null
      // If ronda was closed (by admin or player), redirect to detail view (read-only). La tarjeta de un match de copa
      // va a su match en la copa (LB-I); sin poder leer el torneo, a la ronda (nunca una pantalla en blanco).
      if (esRondaCerrada(r.estado)) {
        const torneo = await conTimeout(fetchTorneoDeLaTarjeta(supabase, r.id), PLAZO_CARGA_SCORER_MS).catch(() => null)
        // A la copa solo si quien abre no tiene su tarjeta por guardar (Fable LB-I P1-1).
        router.replace(await destinoDeLaRondaCerrada(codigo, destinoDeLaTarjetaEnLaCopa(torneo, codigo), r, authUser?.id))
        return
      }
      // Demo rondas son spectator-only: cualquier usuario es redirigido al leaderboard.
      // El scoring usa la UI real en /score, no queremos que toquen demo data.
      if (r.es_demo) { router.replace(`/ronda-libre/${codigo}`); return }
      // Timba libre y Skins (`esJuegoConPlata`): se juegan con UN celular, el de quien lleva el score del grupo
      // (score-grupo). El individual no revisa marcas pendientes, retiros ni la X y rellenaría con par al finalizar:
      // nunca se usa en esos juegos, aunque la ronda llegara sin admin_mode.
      if (esJuegoConPlata(r.formato_juego)) {
        router.replace(anotaLaRonda(r, authUser?.id) ? `/ronda-libre/${codigo}/score-grupo` : `/ronda-libre/${codigo}`)
        return
      }
      // Team formats must use score-grupo (individual scoring doesn't support teams)
      if (isTeamFormat(r.formato_juego)) {
        router.replace(`/ronda-libre/${codigo}/score-grupo`)
        return
      }
      // Admin mode: non-admin members cannot use individual scoring
      if (r.admin_mode) {
        if (anotaLaRonda(r, authUser?.id)) {
          router.replace(`/ronda-libre/${codigo}/score-grupo`)
          return
        }
        // Show message before redirecting
        setAdminRedirectMsg('El admin de grupo lleva tu score. Redirigiendo al leaderboard...')
        setTimeout(() => router.replace(`/ronda-libre/${codigo}`), 1500)
        return
      }
      setRonda(r)

      // BD manda; el respaldo local sólo aporta lo que la BD no tiene. Por encima de
      // todo va la tarjeta que el servidor no confirmó: una corrección hecha sin señal
      // no la pisa la BD (mismo criterio que el scorer de grupo).
      const db = tarjetasDesdeLaRonda(r)
      const initialScores: Record<string, Record<number, number>> = {}
      for (const j of r.ronda_libre_jugadores) {
        initialScores[j.id] = { ...lsLoad(codigo, j.id), ...db[j.id], ...leerRespaldoPendiente(codigo, j.id) }
      }
      setScores(initialScores)

      const hoyos = await cargarHoyosDelScorer(supabase, r)
      setParMap(hoyos.parMap)
      setHoleDataMap(hoyos.holeDataMap)

      // Sin sesión `profiles` no es legible (0 filas SIN error): no se lee y esos
      // jugadores quedan `sinIndice`; el neto se marca no disponible (#511).
      const { hcpMap, hcpAMostrar: mostrar, escalaDelHcpLeida, escalaReintentable } = await resolverHandicapsDelScorer(
        supabase, r, hoyos.finalParTotal, authUser ? leerIndicesDelCliente(supabase) : null,
      )
      if (!vigente) return // se desmontó durante la carga: ni estado ni relectura
      if (!escalaDelHcpLeida && escalaReintentable) releerHcpAMostrar(r, hoyos.finalParTotal, !!authUser)
      setNetoNoDisponible(netoNoDisponibleSinSesion(r, !!authUser))
      setPlayerHcp(hcpMap)
      setHcpAMostrar(() => mostrar)

      // Auto-detect player: if user is logged in and matches a jugador, auto-select
      setAuthUserId(authUser?.id ?? null)
      const matchedPlayer = authUser ? r.ronda_libre_jugadores.find(j => j.user_id === authUser.id) : null
      // If jugadorParam is set OR user matches a player, auto-select and lock
      const preselect = jugadorParam
        ? r.ronda_libre_jugadores.find(j => j.id === jugadorParam)?.id ?? r.ronda_libre_jugadores[0]?.id
        : matchedPlayer?.id ?? (r.ronda_libre_jugadores.length === 1 ? r.ronda_libre_jugadores[0]?.id : null)

      if (preselect) {
        setSelectedPlayer(preselect)
        setActiveJugadorId(preselect)
        const ex = initialScores[preselect] ?? {}
        const orden = hoyosDeLaRonda(r.hoyo_inicio ?? 1, r.holes)
        setCurrentHole(hoyoParaRetomar(orden, h => ex[h] != null))
      } else {
        // Multi-player, no auto-match: show player selection screen
        // Set activeJugadorId to first player so data is loaded, but don't lock
        setActiveJugadorId(r.ronda_libre_jugadores[0]?.id ?? null)
      }
      setLoadError(null)
      setLoading(false)
      } catch (err) {
        captureError(err instanceof Error ? err : new Error(String(err)), { context: 'score_load', level: 'warning' })
        setLoadError(MENSAJE_SCORER_SIN_CONEXION)
        setLoading(false)
        reintento = setTimeout(() => setIntento(i => i + 1), REINTENTO_CARGA_MS)
      }
    }
    load()
    return () => {
      vigente = false
      if (reintento) clearTimeout(reintento)
      relectura?.cancelar()
      window.removeEventListener('online', rearmarRelectura)
      document.removeEventListener('visibilitychange', rearmarRelectura)
    }
  }, [codigo, jugadorParam, router, intento])

  return {
    ronda,
    setRonda,
    scores,
    setScores,
    parMap,
    setParMap,
    holeDataMap,
    setHoleDataMap,
    playerHcp,
    setPlayerHcp,
    hcpAMostrar,
    activeJugadorId,
    setActiveJugadorId,
    selectedPlayer,
    setSelectedPlayer,
    currentHole,
    setCurrentHole,
    loading,
    loadError,
    adminRedirectMsg,
    authUserId,
    netoNoDisponible,
  }
}
