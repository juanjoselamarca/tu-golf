'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { esRondaCerrada } from '@/lib/data/ronda-libre-estado'
import { sesionDelScorer } from '@/lib/auth/sesion-del-scorer'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import type { RondaLibre, HoleData } from '@/types/ronda'
import { isTeamFormat } from '@/golf/formats'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { anotaLaRonda } from '@/golf/ronda-libre/permisos'
import { seleccionDelScorer, type PantallaDelScorer } from './seleccion-del-scorer'
import {
  fetchRondaLibreParaScorer,
  cargarHoyosDelScorer,
  tarjetasDesdeLaRonda,
  MENSAJE_SCORER_SIN_CONEXION,
  REINTENTO_CARGA_MS,
  PLAZO_CARGA_SCORER_MS,
} from '@/lib/data/ronda-libre-scorer'
import { conTimeout } from '@/lib/red/con-timeout'
import { fetchTorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { destinoDeLaTarjetaEnLaCopa } from '@/lib/torneo/match-en-la-copa'
import { destinoDeLaRondaCerrada } from './useTerminarEnLaCopa'
import { useHandicapsDelScorer } from './useHandicapsDelScorer'
import type { HcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { loadScores as lsLoad } from '@/lib/ronda/score-storage'
import { leerRespaldoPendiente } from '@/lib/ronda/respaldo-local'
import { limpiarCopiaLocalDeRonda } from '@/lib/ronda/score-storage'
import { captureError } from '@/lib/error-tracking'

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
  /** El neto no se pudo armar en este teléfono (sin sesión y sin la respuesta pública, `useHandicapsDelScorer`): el
   *  scorer muestra la clasificación bruta con aviso de error mientras la relee. */
  netoNoDisponible: boolean
  /** El jugador al que se anotaba (o el del link) ya no está en la ronda: no se anota a nadie (`seleccionDelScorer`). */
  jugadorFueraDeLaRonda: boolean
}

/**
 * Carga de la ronda para el scorer INDIVIDUAL: la ronda, las tarjetas (BD +
 * respaldo local), par/SI/yardaje por hoyo y course handicap por jugador —
 * todo por la capa de datos `@/lib/data/ronda-libre-scorer` (compartida con
 * el scorer de grupo). Acá quedan las decisiones propias de esta pantalla:
 * a quién redirigir (ronda cerrada, demo, formato por equipos, admin mode) y
 * qué jugador queda seleccionado.
 */

export function useRondaScoreData(codigo: string, jugadorParam: string | null): RondaScoreData {
  const router = useRouter()

  const [ronda, setRonda] = useState<RondaLibre | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeJugadorId, setActiveJugadorId] = useState<string | null>(null)
  const [currentHole, setCurrentHole] = useState(1)
  const [scores, setScores] = useState<Record<string, Record<number, number>>>({})
  const [parMap, setParMap] = useState<Record<number, number>>({})
  const [holeDataMap, setHoleDataMap] = useState<Record<number, HoleData>>({})
  /** Sube para reintentar la carga cuando el servidor no respondió (caída 04-oct), o cuando la ronda cambió. */
  const [intento, setIntento] = useState(0)
  const recargarLaRonda = useCallback(() => setIntento(i => i + 1), [])
  const { playerHcp, setPlayerHcp, hcpAMostrar, netoNoDisponible, cargar: cargarHandicaps, cancelar: cancelarHandicaps } =
    useHandicapsDelScorer({ alCambiarLaRonda: recargarLaRonda })
  const [adminRedirectMsg, setAdminRedirectMsg] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null)
  /** Id del jugador que ya no está en la ronda (`seleccionDelScorer`); `null` = se anota con normalidad. */
  const [fueraDe, setFueraDe] = useState<string | null>(null)
  /** Lo que hay en pantalla una vez cargada la ronda (jugador elegido, hoyo, el que salió): una recarga lo conserva. */
  const enPantallaRef = useRef<PantallaDelScorer | null>(null)
  useEffect(() => {
    if (!loading && ronda) enPantallaRef.current = { seleccionado: selectedPlayer, hoyo: currentHole, fueraDe }
  }, [loading, ronda, selectedPlayer, currentHole, fueraDe])
  const [authUserId, setAuthUserId] = useState<string | null>(null)

  /* ── Load ronda ── */
  useEffect(() => {
    let reintento: ReturnType<typeof setTimeout> | undefined
    let vigente = true
    const load = async () => {
      try {
      const supabase = createClient()
      // Caída del 04-oct-2026: un timeout devolvía "no existe" y el scorer mandaba
      // al jugador al dashboard. Sin servidor: pantalla de espera que reintenta sola.
      // Con el scorer ya abierto (una recarga), sin señal se sigue anotando en pantalla y se reintenta callado: la
      // pantalla de error sacaría al golfista de un scorer que funciona sin red (Opus PR2 v5).
      const sinConexion = () => {
        if (!enPantallaRef.current) setLoadError(MENSAJE_SCORER_SIN_CONEXION)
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
      // BD manda; el respaldo local sólo aporta lo que la BD no tiene. Por encima de
      // todo va la tarjeta que el servidor no confirmó: una corrección hecha sin señal
      // no la pisa la BD (mismo criterio que el scorer de grupo).
      const db = tarjetasDesdeLaRonda(r)
      const initialScores: Record<string, Record<number, number>> = {}
      for (const j of r.ronda_libre_jugadores) {
        initialScores[j.id] = { ...lsLoad(codigo, j.id), ...db[j.id], ...leerRespaldoPendiente(codigo, j.id) }
      }
      const hoyos = await cargarHoyosDelScorer(supabase, r)

      // Con qué puntúa y qué HCP se muestra de cada jugador (sin sesión, desde la respuesta pública).
      // Una carga anulada (desmontaje, reintento, otro jugador) no toca la vigente: `cargar` anula la anterior.
      if (!vigente) return
      await cargarHandicaps(supabase, r, hoyos.finalParTotal, !!authUser)
      if (!vigente) return // se desmontó durante la carga

      // Todo se aplica junto, después de la última lectura (Opus PR2 v6): una recarga cortada a medias deja la versión
      // anterior entera (nunca ronda nueva con hoyos viejos), y lo que el golfista hizo mientras se recargaba (anotar,
      // cambiar de hoyo, elegir jugador) es lo que se conserva: `enPantallaRef` se lee recién acá.
      // En una recarga, la tarjeta del que se anota sale de la pantalla: un golpe ya confirmado puede no venir en la
      // lectura y el siguiente toque lo devolvería a su valor viejo (Opus PR2 v5).
      const anterior = enPantallaRef.current
      const sel = seleccionDelScorer({
        jugadores: r.ronda_libre_jugadores, hoyoInicio: r.hoyo_inicio, holes: r.holes, scores: initialScores,
        jugadorParam, authUserId: authUser?.id ?? null, anterior,
      })
      const anotando = anterior ? sel.seleccionado : null
      setRonda(r)
      setScores(prev => anotando
        ? { ...initialScores, [anotando]: { ...initialScores[anotando], ...prev[anotando] } }
        : initialScores)
      setParMap(hoyos.parMap)
      setHoleDataMap(hoyos.holeDataMap)
      setAuthUserId(authUser?.id ?? null)
      setFueraDe(sel.fueraDe)
      setSelectedPlayer(sel.seleccionado)
      setActiveJugadorId(sel.activo)
      if (sel.hoyo != null) setCurrentHole(sel.hoyo)
      setLoadError(null)
      setLoading(false)
      } catch (err) {
        captureError(err instanceof Error ? err : new Error(String(err)), { context: 'score_load', level: 'warning' })
        if (!enPantallaRef.current) setLoadError(MENSAJE_SCORER_SIN_CONEXION)
        setLoading(false)
        reintento = setTimeout(() => setIntento(i => i + 1), REINTENTO_CARGA_MS)
      }
    }
    load()
    return () => {
      vigente = false
      if (reintento) clearTimeout(reintento)
      cancelarHandicaps()
    }
  }, [codigo, jugadorParam, router, intento, cargarHandicaps, cancelarHandicaps])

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
    jugadorFueraDeLaRonda: fueraDe != null,
  }
}
