'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import type React from 'react'
import { createClient } from '@/lib/supabase'
import { saveRondaLibreScores, nuevaSecuencia } from '@/lib/data/ronda-libre-scores'
import { addToast } from '@/hooks/useToast'
import type { SaveStatus } from '../types'
import type { useScoreSync } from '@/hooks/useScoreSync'
import {
  RONDA_ERRCODE, esRechazoDeAnotadorDesactivado, esRechazoDeTarjetaAjena, esRechazoQueDescarta, rechazoQuePuedeSerSesion,
} from '@/lib/data/ronda-libre-cierre'
import { confirmarRondaBorrada } from '@/lib/data/ronda-libre-estado'
import { AVISO_GOLPES_LLEGARON_TARDE, AVISO_RONDA_NO_EXISTE, AVISO_TARJETA_RECHAZADA, AVISO_TARJETA_TOMADA } from '@/components/ronda/finalizar-copy'
import { avisoFinalizarSinSesion, avisoSesionCerrada, type AvisoSesionCerrada } from '@/lib/auth/aviso-sesion-cerrada'
import { sesionDelScorer } from '@/lib/auth/sesion-del-scorer'
import { limpiarCopiaLocalDeRonda } from '@/lib/ronda/score-storage'
import { marcarRespaldoRechazado, marcarRespaldoSincronizado, marcarRespaldosDeRondaCerrada } from '@/lib/ronda/respaldo-local'

type ScoreSyncReturn = ReturnType<typeof useScoreSync>

interface UseScoreSaveOptions {
  codigo: string
  isOnline: boolean
  scoreSync: ScoreSyncReturn
  /** Llamado al guardar exitosamente — UI feedback: haptic + save check visible */
  onSaveSuccess?: () => void
  /** Llamado cuando supabase reporta que la ronda ya fue finalizada */
  onRondaFinalized?: () => void
  /** La ronda ya no existe (P0001): las copias locales ya se borraron; sacar al jugador. */
  onRondaNoExiste?: () => void
  /**
   * La tarjeta la tomó el organizador (o se la pasó a otro) mientras se anotaba: el aviso ya salió; sacar al jugador
   * como lo hace la recarga (al leaderboard). Se llama una sola vez.
   */
  onTarjetaTomada?: () => void
  /**
   * Quién tenía sesión al abrir el scorer (`useRondaScoreData`). Un P0003 sin sesión en el teléfono da el aviso
   * persistente con "Iniciar sesión": "Tu sesión se cerró" si la había al abrir, "Inicia sesión para guardar" si no.
   */
  authUserId?: string | null
}

/**
 * Cómo terminó un guardado en el servidor (los avisos de finalizada/sin permiso/no existe ya los da el
 * hook). `no_existe`: la ronda se borró (P0001); las copias locales de la ronda ya están borradas.
 * `rechazado`: el servidor rechazó la tarjeta en firme (P0004 / 22023); reintentar no cambia nada.
 */
export type ResultadoGuardado = 'guardado' | 'finalizada' | 'sin_permiso' | 'no_existe' | 'rechazado' | 'sin_conexion'

export interface UseScoreSaveResult {
  saveScores: (jugadorId: string, holeScores: Record<number, number>) => Promise<void>
  /** Guarda sin la espera del debounce, como cualquier otro guardado (Finalizar también lo espera). Para el reenvío del respaldo local. */
  saveImmediately: (jugadorId: string, holeScores: Record<number, number>) => Promise<ResultadoGuardado>
  /**
   * Guarda YA (sin la espera del debounce) y espera la respuesta del servidor.
   * Para Finalizar: la ronda no se cierra ni se lee "fresca" con un hoyo en vuelo.
   * Antes espera los guardados que ya hubieran salido (si no, un reintento con la
   * tarjeta vieja podía aterrizar después y pisar el último golpe). Sin conexión o
   * ronda ya cerrada no avisa ni redirige: el que llama decide qué hacer.
   */
  guardarAhora: (jugadorId: string, holeScores: Record<number, number>) => Promise<ResultadoGuardado>
  /** Lo que espera el debounce sale ya, y espera a que lleguen todos los guardados en curso (resumen del hoyo). */
  enviarPendiente: () => Promise<void>
  /** Finalizar en curso, desde el toque hasta el cierre: mientras tanto ningún guardado avisa ni redirige. */
  marcarFinalizando: (enCurso: boolean) => void
  saveStatus: SaveStatus
  /**
   * Hay que iniciar sesión para guardar (P0003 sin sesión en el teléfono, ronda no demo): aviso persistente con
   * "Iniciar sesión" que vuelve a la última tarjeta rechazada. Se apaga con el siguiente guardado que llega.
   */
  sesionCerrada: AvisoSesionCerrada | null
  hasUnsaved: boolean
  setHasUnsaved: React.Dispatch<React.SetStateAction<boolean>>
}

/**
 * Encapsula toda la logica de guardado del scorer:
 * - Guardado local optimista SIEMPRE antes de tocar supabase
 * - Manejo offline con saveStatus='offline'
 * - Validacion de estado de ronda antes de update
 * - Retry loop (3 intentos) ante fallo de red
 * - Callbacks para UI feedback (onSaveSuccess) y navegacion (onRondaFinalized)
 */
export function useScoreSave(opts: UseScoreSaveOptions): UseScoreSaveResult {
  const { codigo, isOnline, scoreSync, onSaveSuccess, onRondaFinalized, onRondaNoExiste, onTarjetaTomada, authUserId = null } = opts

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const [hasUnsaved, setHasUnsaved] = useState(false)
  // Los guardados al servidor en curso (con sus reintentos), para que
  // guardarAhora no corra en paralelo con ninguno anterior.
  const enVueloRef = useRef(new Set<Promise<ResultadoGuardado>>())
  // Finalizar en curso (lo marcan Finalizar y guardarAhora): ningún guardado avisa ni redirige.
  const finalizandoRef = useRef(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingSaveRef = useRef<{ jugadorId: string; holeScores: Record<number, number> } | null>(null)
  // El servidor dijo que la ronda ya no existe (P0001) y las copias locales se borraron: desde acá
  // nada vuelve a escribir el respaldo (un toque más lo recrearía y el banner volvería para siempre).
  const rondaBorradaRef = useRef(false)
  // La tarjeta la anota ahora otro teléfono (P0003 `tarjeta_de_otro_anotador` con sesión): un solo aviso y una sola
  // salida; lo que esperaba en el debounce ya no se manda (el servidor lo rechazaría igual).
  const tarjetaTomadaRef = useRef(false)
  // Un solo aviso persistente: los guardados siguientes lo actualizan (a qué tarjeta vuelve), no lo repiten.
  const [sesionCerrada, setSesionCerradaState] = useState<AvisoSesionCerrada | null>(null)
  // Espejo para leerlo dentro de un guardado en curso (el estado del closure puede ser de antes).
  const sesionCerradaRef = useRef<AvisoSesionCerrada | null>(null)
  const setSesionCerrada = useCallback((v: AvisoSesionCerrada | null) => { sesionCerradaRef.current = v; setSesionCerradaState(v) }, [])

  // Cleanup: si el componente se desmonta con un save pendiente, disparar
  // inmediatamente para no perder el último tap (CERO FALLOS).
  useEffect(() => () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    // Flush: si hay data pendiente, enviar al server ahora
    const pending = pendingSaveRef.current
    if (pending && !rondaBorradaRef.current) {
      pendingSaveRef.current = null
      // Fire-and-forget — el componente ya se desmontó, no podemos actualizar state.
      // El score ya está en el respaldo local (saveScores): si el RPC falla, se re-sincroniza al
      // volver. Si llega, el respaldo se marca sincronizado (si no, el banner "Sincronizando…"
      // quedaba con una tarjeta que el servidor ya tenía); si la ronda ya no existe, se limpia.
      const supabase = createClient()
      const scoresObj: Record<string, number> = {}
      for (const [k, v] of Object.entries(pending.holeScores)) scoresObj[String(k)] = v
      const { jugadorId, holeScores } = pending
      saveRondaLibreScores(supabase, { codigo, jugadorId, delta: scoresObj }).then(({ error }) => {
        // Tarjeta de torneo que ya anota otro teléfono: el servidor los guardó como tardíos (ya están allá).
        if (!error || esRechazoDeAnotadorDesactivado(error)) marcarRespaldoSincronizado(codigo, jugadorId, holeScores)
        // Tarjeta ajena: con `auth.uid()` NULL también sale así (sesión perdida). Queda pendiente: al volver al scorer
        // se mira la sesión del teléfono antes de darla por ajena.
        else if (esRechazoDeTarjetaAjena(error)) return
        // Ronda cerrada: lo sin enviar sale del banner y se guarda (se puede reabrir).
        else if (error.code === RONDA_ERRCODE.FINALIZED) marcarRespaldosDeRondaCerrada(codigo)
        // P0001 sólo se limpia con la ronda confirmada como borrada (también sale si falta el jugador).
        // Viva: rechazo de esta tarjeta, que sale del banner (reenviarla da lo mismo). Cerrada: como P0002.
        else if (error.code === RONDA_ERRCODE.NOT_FOUND) {
          return confirmarRondaBorrada(supabase, codigo).then(v => {
            if (v === 'ronda_borrada') limpiarCopiaLocalDeRonda(codigo)
            else if (v === 'ronda_cerrada') marcarRespaldosDeRondaCerrada(codigo)
            else if (v === 'ronda_viva') marcarRespaldoRechazado(codigo, jugadorId, holeScores)
          })
        }
        else if (esRechazoQueDescarta(error)) marcarRespaldoRechazado(codigo, jugadorId, holeScores)
      }).catch(() => { /* silent — local backup existe */ })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al desmontar; codigo es fijo por página
  }, [])

  // executeSave: la lógica real de guardado (local + RPC + retries).
  const ejecutarGuardado = useCallback(async (
    jugadorId: string,
    holeScores: Record<number, number>,
    paraFinalizar: boolean,
  ): Promise<ResultadoGuardado> => {
    // La ronda ya no existe: no se manda nada (ni se vuelve a avisar).
    if (rondaBorradaRef.current) return 'no_existe'
    setSaveStatus('saving')
    // Local ya se guardó en saveScores (debounce wrapper) — acá solo va al server.

    if (!isOnline) { setSaveStatus('offline'); return 'sin_conexion' }

    // La validación de estado (en_curso vs finalizada) la hace el RPC server-side
    // (error P0002). Antes había una query SELECT previa que añadía 100-200ms de
    // latencia en cada score. Eliminada: el RPC ya cubre ese caso.

    const scoresObj: Record<string, number> = {}
    for (const [k, v] of Object.entries(holeScores)) scoresObj[String(k)] = v  // Explicit string keys for JSONB
    // Los reintentos mandan la misma tarjeta: con su secuencia, el servidor no la deja pisar a una más nueva.
    const seq = nuevaSecuencia()

    let success = false
    let rondaFinalizedRpc = false
    let forbiddenRpc = false
    let sinSesion = false
    let tarjetaTomada = false
    let noExisteRpc = false
    let rechazadoRpc = false
    let entregadoComoTardio = false
    let intentos = 0
    while (!success && intentos < 3) {
      const supabase = createClient()
      // Audit 2026-05-17 P0 #1: RPC hace merge atómico server-side (`scores || delta`)
      // en vez del UPDATE completo que perdía hoyos si el estado React quedaba stale.
      const { error } = await saveRondaLibreScores(supabase, { codigo, jugadorId: jugadorId, delta: scoresObj, seq })
      if (!error) { success = true }
      else if (error.code === RONDA_ERRCODE.FINALIZED) { rondaFinalizedRpc = true; break }
      // Tarjeta de torneo que ya anota otro teléfono (centinela de la RPC): el servidor guardó estos golpes como
      // tardíos para el organizador. Ya están allá: no se reintentan ni quedan pendientes.
      else if (esRechazoDeAnotadorDesactivado(error)) { entregadoComoTardio = true; break }
      // Sin permiso sobre esta tarjeta: reintentar no cambia nada. Si el teléfono ya no tiene sesión (expiró o
      // se cerró en otro dispositivo), el RPC corrió como anónimo: no es la tarjeta, es la sesión.
      else if (error.code === RONDA_ERRCODE.FORBIDDEN) {
        forbiddenRpc = true
        // La ronda demo también responde P0003 y es de permiso. Si no, se mira la sesión del teléfono: sin sesión
        // (la perdió o la página abrió ya sin ella) es el aviso de iniciar sesión; con sesión, la tarjeta es ajena
        // de verdad; sin poder confirmarla (red), como falta de conexión.
        if (rechazoQuePuedeSerSesion(error)) {
          const sesion = await sesionDelScorer(supabase)
          if (sesion.estado === 'sin_sesion') sinSesion = true
          else if (sesion.estado === 'sin_conexion') forbiddenRpc = false  // cae en !success → 'sin_conexion'
          // Con sesión, la tarjeta de torneo ajena no es cuenta equivocada: /score sólo abre tarjetas sin anotador, así
          // que otro la tomó mientras se anotaba (cambiar_anotador_de_grupo). El P0003 sin DETAIL es el de cuenta equivocada.
          else if (esRechazoDeTarjetaAjena(error)) tarjetaTomada = true
        }
        break
      }
      // No encontró ronda+jugador: se confirma con la ronda antes de tratarla como borrada.
      // Borrada → salir (reintentar no la trae de vuelta). Cerrada → como P0002. Viva → rechazo de
      // esta tarjeta. Sin señal para confirmarlo → como falta de conexión, sin limpiar nada.
      else if (error.code === RONDA_ERRCODE.NOT_FOUND) {
        const veredicto = await confirmarRondaBorrada(supabase, codigo)
        if (veredicto === 'ronda_borrada') noExisteRpc = true
        else if (veredicto === 'ronda_cerrada') rondaFinalizedRpc = true
        else if (veredicto === 'ronda_viva') rechazadoRpc = true
        break
      }
      // Cualquier otro rechazo firme del servidor tampoco se arregla reintentando.
      else if (esRechazoQueDescarta(error)) { rechazadoRpc = true; break }
      else {
        // Backoff exponencial: 400ms, 800ms. Alineado con score-grupo.
        if (intentos < 2) {
          await new Promise(r => setTimeout(r, 400 * (intentos + 1)))
        }
        intentos++
      }
    }

    if (rondaFinalizedRpc) {
      setSaveStatus('error')
      // Respuesta firme: lo sin enviar sale del banner ya (no al próximo reload), y NO se borra:
      // la ronda se puede reabrir y el conciliador lo devuelve al banner.
      marcarRespaldosDeRondaCerrada(codigo)
      // Finalizar sigue por su cuenta (la tarjeta va igual al historial): ni aviso ni redirect.
      if (paraFinalizar || finalizandoRef.current) return 'finalizada'
      addToast({ type: 'warning', title: 'Ronda finalizada', message: 'El administrador cerro esta ronda. Tus scores estan guardados en tu dispositivo.', duration: 8000 })
      onRondaFinalized?.()
      return 'finalizada'
    }
    if (noExisteRpc) {
      // Un guardado anterior ya lo resolvió (aviso + salida): éste no repite nada.
      if (rondaBorradaRef.current) return 'no_existe'
      rondaBorradaRef.current = true
      setSaveStatus('error')
      // Nadie podrá subir estas tarjetas: si quedaran, el banner "Sincronizando…" seguiría en toda la app.
      // Lo que esperaba en el debounce tampoco sale (la ronda no existe).
      if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null }
      pendingSaveRef.current = null
      setHasUnsaved(false)
      limpiarCopiaLocalDeRonda(codigo)
      // Finalizar avisa y saca al jugador por su cuenta.
      if (paraFinalizar || finalizandoRef.current) return 'no_existe'
      addToast({ ...AVISO_RONDA_NO_EXISTE, type: 'info', duration: 8000 })
      onRondaNoExiste?.()
      return 'no_existe'
    }
    if (rechazadoRpc) {
      setSaveStatus('error')
      // El servidor no la va a aceptar nunca: si siguiera pendiente, el banner "Sincronizando…" quedaba pegado
      // en toda la app y cada vuelta al scorer la reenviaba. Se guarda unos días y se barre; un golpe nuevo
      // la vuelve a intentar.
      marcarRespaldoRechazado(codigo, jugadorId, holeScores)
      // Avisa también el guardado de Finalizar (que se detiene sin cerrar); no los anteriores en vuelo.
      if (paraFinalizar || !finalizandoRef.current) addToast({ ...AVISO_TARJETA_RECHAZADA, type: 'error', duration: 8000 })
      return 'rechazado'
    }
    if (entregadoComoTardio) {
      setSaveStatus('idle')
      setHasUnsaved(false)
      scoreSync.marcarSincronizado(holeScores)
      addToast({ ...AVISO_GOLPES_LLEGARON_TARDE, type: 'info', duration: 8000 })
      return 'sin_permiso'
    }
    if (forbiddenRpc && tarjetaTomada) {
      setSaveStatus('idle')
      // Nada más de esta pantalla va a subir: lo que esperaba sale del debounce y la tarjeta, del banner
      // "Sincronizando…" (queda unos días en el teléfono y se barre). El organizador no la ve: el aviso le pide al
      // jugador que le dicte sus últimos golpes a quien anota.
      if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null }
      pendingSaveRef.current = null
      setHasUnsaved(false)
      // Sin `holeScores`: el golpe que esperaba ya escribió un respaldo más nuevo que esta tarjeta y tampoco va a
      // subir; si sólo se marcara la enviada, ése quedaría pendiente y el banner, pegado.
      marcarRespaldoRechazado(codigo, jugadorId)
      if (tarjetaTomadaRef.current) return 'sin_permiso'
      // Un guardado anterior en vuelo durante Finalizar no sale: lo resuelve el de Finalizar, que llega después.
      if (!paraFinalizar && finalizandoRef.current) return 'sin_permiso'
      tarjetaTomadaRef.current = true
      // 12 s: el jugador sale de /score y es lo único que le dice qué hacer con lo que no subió.
      addToast({ ...AVISO_TARJETA_TOMADA, type: 'info', duration: 12000 })
      onTarjetaTomada?.()
      return 'sin_permiso'
    }
    if (forbiddenRpc && sinSesion) {
      setSaveStatus('error')
      // Antes: "No puedes anotar esta tarjeta… inicia sesión con la cuenta del jugador" a quien ES el jugador,
      // sin salida, repetido en cada golpe. El respaldo local queda pendiente (P0003 no lo descarta) y
      // useOfflineResync lo reenvía al volver al scorer con la sesión. Sin toast ni redirección sola: un aviso
      // persistente con "Iniciar sesión", y el jugador sigue anotando mientras. "Tu sesión se cerró" sólo si la
      // tenía al abrir; si la página abrió sin ella, "Inicia sesión para guardar".
      // Vuelve a ESTA tarjeta (?j): el reenvío es por tarjeta abierta; sin ?j el scorer abre la del dueño.
      setSesionCerrada(avisoSesionCerrada(`/ronda-libre/${codigo}/score?j=${encodeURIComponent(jugadorId)}`, { habiaSesion: !!authUserId }))
      // Finalizar se detiene sin cerrar: que el toque tenga respuesta en el momento (el aviso fijo ya está).
      if (paraFinalizar) addToast({ ...avisoFinalizarSinSesion({ habiaSesion: !!authUserId }), type: 'error', duration: 7000 })
      return 'sin_permiso'
    }
    if (forbiddenRpc) {
      setSaveStatus('error')
      addToast({ type: 'error', title: 'No puedes anotar esta tarjeta', message: 'Inicia sesión con la cuenta del jugador o pídele a quien creó la ronda que anote. Tus scores están guardados en tu dispositivo.', duration: 8000 })
      return 'sin_permiso'
    }
    if (!success) {
      setSaveStatus('error')
      // El aviso de sesión estaba puesto y este guardado falló por otra cosa (5xx, red): si el teléfono ya tiene
      // sesión (la recuperó en otra pestaña o se renovó), "inicia sesión" ya no es cierto. Sin señal para
      // confirmarlo, el aviso se queda.
      if (sesionCerradaRef.current && (await sesionDelScorer(createClient())).estado === 'ok') setSesionCerrada(null)
      if (!paraFinalizar && !finalizandoRef.current) addToast({ type: 'error', title: 'Error al guardar', message: 'No se pudo conectar despues de 3 intentos. Tus scores estan guardados en tu dispositivo.', duration: 8000 })
      return 'sin_conexion'
    } else {
      setSaveStatus('saved'); setHasUnsaved(false)
      // Un guardado llegó: hay sesión de nuevo (o nunca faltó para esta tarjeta), el aviso ya no aplica.
      setSesionCerrada(null)
      scoreSync.marcarSincronizado(holeScores)
      // UI feedback delegado al caller (page.tsx) via onSaveSuccess
      onSaveSuccess?.()
      setTimeout(() => setSaveStatus('idle'), 1500)
      return 'guardado'
    }
  }, [codigo, isOnline, scoreSync, onSaveSuccess, onRondaFinalized, onRondaNoExiste, onTarjetaTomada, authUserId, setSesionCerrada])

  const executeSave = useCallback((
    jugadorId: string,
    holeScores: Record<number, number>,
    { paraFinalizar = false }: { paraFinalizar?: boolean } = {},
  ): Promise<ResultadoGuardado> => {
    const guardado = ejecutarGuardado(jugadorId, holeScores, paraFinalizar)
    enVueloRef.current.add(guardado)
    void guardado.finally(() => { enVueloRef.current.delete(guardado) })
    return guardado
  }, [ejecutarGuardado])

  // saveScores: debounce 500ms — si el usuario toca +/- rápido, solo el último
  // valor se envía al servidor. El guardado local es inmediato (dentro de executeSave).
  // Alineado con score-grupo que ya tiene debounce de 500ms.
  const saveScores = useCallback((jugadorId: string, holeScores: Record<number, number>): Promise<void> => {
    if (rondaBorradaRef.current || tarjetaTomadaRef.current) return Promise.resolve()
    pendingSaveRef.current = { jugadorId, holeScores }
    setHasUnsaved(true)

    // Guardar localmente inmediato (funciona sin internet)
    scoreSync.guardarLocal(holeScores)

    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      const pending = pendingSaveRef.current
      if (pending) {
        pendingSaveRef.current = null
        void executeSave(pending.jugadorId, pending.holeScores)
      }
    }, 500)

    return Promise.resolve()
  }, [scoreSync, executeSave])

  const guardarAhora = useCallback(async (jugadorId: string, holeScores: Record<number, number>): Promise<ResultadoGuardado> => {
    if (rondaBorradaRef.current) return 'no_existe'
    // Lo que esperaba en el debounce queda contenido en esta tarjeta (es la más nueva).
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null }
    pendingSaveRef.current = null
    setHasUnsaved(true)
    scoreSync.guardarLocal(holeScores)
    // Los guardados que ya salieron terminan primero: el de Finalizar es el último en llegar.
    const finalizandoAntes = finalizandoRef.current
    finalizandoRef.current = true
    try {
      await Promise.allSettled(enVueloRef.current)
      return await executeSave(jugadorId, holeScores, { paraFinalizar: true })
    } finally {
      finalizandoRef.current = finalizandoAntes
    }
  }, [scoreSync, executeSave])

  const enviarPendiente = useCallback(async (): Promise<void> => {
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null }
    const pending = pendingSaveRef.current
    pendingSaveRef.current = null
    if (pending) void executeSave(pending.jugadorId, pending.holeScores)
    await Promise.allSettled(enVueloRef.current)
  }, [executeSave])

  const marcarFinalizando = useCallback((enCurso: boolean) => { finalizandoRef.current = enCurso }, [])

  return { saveScores, saveImmediately: executeSave, guardarAhora, enviarPendiente, marcarFinalizando, saveStatus, sesionCerrada, hasUnsaved, setHasUnsaved }
}
