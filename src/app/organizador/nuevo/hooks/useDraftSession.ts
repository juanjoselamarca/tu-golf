'use client'

// src/app/organizador/nuevo/hooks/useDraftSession.ts
//
// Ciclo de vida del borrador en el wizard:
// - Arranque directo (`arranque`): crea o reusa el borrador solo, sin preguntar. Si falla, el modal con el error.
// - Modal de «otras formas de empezar» (desde cero / plantilla / duplicar / reanudar).
// - Carga del borrador activo al store cuando cambia `activeDraftId`.
// - Aplicación de la plantilla elegida UNA vez que el store quedó inicializado
//   (sin polling: se aplica en el mismo tick del `init`).
// - Limpieza del store al desmontar.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { recordarOrigenDelBorrador } from '../origen-del-borrador'
import { useDraftStore } from '@/lib/draft/store'
import {
  createDraft,
  duplicateDraftFromTournament,
  fetchDraft,
  type DraftRecord,
} from '@/lib/data/tournament-drafts'
import { templateToPartial, type TournamentTemplate } from '../tournament-templates'
import { configJuntoAlPrimero, type EventoNuevo } from '../evento-nuevo'
import type { Arranque } from '../arranque'
import { borradorSinTocar } from '@/lib/draft/borrador-sin-tocar'
import { modoSinElegir } from '@/golf/tournament-modo'
import { eventoRecordadoDelBorrador, olvidarEventoDelBorrador, recordarEventoDelBorrador, rutaDelBorrador, rutaDelBorradorEnSuEvento } from '../evento-del-borrador'
import type { TournamentConfig } from '@/lib/draft/types'

export interface DraftSession {
  activeDraftId: string | undefined
  loading: boolean
  loadError: string | null
  showStartModal: boolean
  creating: boolean
  startFromScratch: () => Promise<void>
  startFromTemplate: (template: TournamentTemplate) => Promise<void>
  duplicateFromTournament: (tournamentId: string) => Promise<void>
  /** Segundo torneo de un evento: borrador en blanco con la cancha, la fecha y los hoyos del primero. */
  startJuntoAlPrimero: () => Promise<void>
  resumeDraft: (draftId: string) => void
  /** Desde el editor: las otras formas de empezar (plantilla, duplicar, retomar un borrador). */
  verOtrasFormas: () => Promise<void>
  /** Con un borrador ya abierto: cierra el modal y vuelve a él. */
  volverAlBorrador?: () => void
}

/** Lo que se aplica al borrador recién creado apenas carga (plantilla o «junto al primero»). */
interface PendingSetup {
  draftId: string
  partial: (config: TournamentConfig) => Partial<TournamentConfig>
}

interface LoadResult {
  draftId: string
  error: string | null
}

const ESPERA_AL_GUARDAR_MS = 3000

/** Guarda lo escrito antes de salir del borrador. Sin señal no retiene: lo pendiente vive en el navegador y se reenvía al reabrirlo. */
export async function guardarLoEscrito(): Promise<void> {
  await Promise.race([useDraftStore.getState().flush(), new Promise<void>((listo) => setTimeout(listo, ESPERA_AL_GUARDAR_MS))])
}

/** `evento`: en un «Evento de dos formatos», la URL del borrador abierto lo conserva (una recarga sigue en el evento). */
export function useDraftSession(initialDraftId?: string, evento: EventoNuevo | null = null, arranque: Arranque | null = null): DraftSession {
  const router = useRouter()
  const [activeDraftId, setActiveDraftId] = useState<string | undefined>(initialDraftId)
  // Resultado de la última carga: `loading` se deriva de si corresponde al
  // borrador activo (sin setState síncrono dentro del effect).
  const [loaded, setLoaded] = useState<LoadResult | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [showStartModal, setShowStartModal] = useState<boolean>(!initialDraftId && !arranque)
  // Al abrir uno, la URL pasa a tenerlo (`initialDraftId` cambia sin montar de nuevo): se mira solo cómo llegó.
  const [sinBorradorPedido] = useState<boolean>(!initialDraftId)
  // Si se fue de la pantalla mientras se creaba, no se lo trae de vuelta.
  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])
  const [creating, setCreating] = useState<boolean>(false)
  // Arreglo inicial elegido en el modal, atado al id del borrador que lo va a recibir.
  const pendingSetup = useRef<PendingSetup | null>(null)

  const init = useDraftStore((s) => s.init)
  const reset = useDraftStore((s) => s.reset)

  // Carga del borrador activo (vino por URL o lo acabamos de crear).
  useEffect(() => {
    if (!activeDraftId) return
    let cancelled = false
    // Un guardado que venía en camino (se pasó al evento con mala señal) termina antes de leer: si no, se leería la
    // versión anterior y, con la cola ya vacía, lo escrito desaparecería de la pantalla.
    useDraftStore
      .getState()
      .flush()
      .then(() => (cancelled ? null : fetchDraft(activeDraftId)))
      .then((draft) => {
        if (cancelled || !draft) return
        init(draft.id, {
          config: draft.config,
          version: draft.version,
          collaborators: draft.collaborators,
        })
        const pending = pendingSetup.current
        if (pending && pending.draftId === draft.id) {
          pendingSetup.current = null
          const state = useDraftStore.getState()
          if (state.config) {
            state.applyChange(pending.partial(state.config), 'manual')
          }
        }
        setLoaded({ draftId: activeDraftId, error: null })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoaded({
          draftId: activeDraftId,
          error: err instanceof Error ? err.message : 'Error cargando draft',
        })
        // Llegó sin pedir un borrador: si el que se abrió solo no carga, queda dónde seguir, no un texto sin salida.
        if (sinBorradorPedido) setShowStartModal(true)
      })
    return () => {
      cancelled = true
    }
  }, [activeDraftId, init, sinBorradorPedido])

  // El borrador y su evento: abierto dentro del evento, se recuerda; abierto sin él (Mis Torneos, «Continuar un
  // borrador» suelto, volver tras vencer la sesión), vuelve a la URL del evento para que al crearlo se una.
  useEffect(() => {
    if (!initialDraftId) return
    if (evento) {
      recordarEventoDelBorrador(initialDraftId, evento)
      return
    }
    const recordado = eventoRecordadoDelBorrador(initialDraftId)
    if (recordado) router.replace(rutaDelBorradorEnSuEvento(initialDraftId, recordado))
  }, [initialDraftId, evento, router])

  const loadedActive = loaded !== null && loaded.draftId === activeDraftId
  // Mientras viaja la redirección al evento, el editor no se muestra suelto (en el servidor no hay localStorage: da
  // false, y el primer render del cliente igual está cargando, así que no cambia lo hidratado).
  const [vuelveAlEvento] = useState(() => !evento && !!initialDraftId && eventoRecordadoDelBorrador(initialDraftId) !== null)
  const loading = vuelveAlEvento || (activeDraftId ? !loadedActive : !showStartModal)
  // Un error al crear manda: con un borrador ya abierto, las otras formas también pueden fallar.
  const loadError = createError ?? (loadedActive ? loaded.error : null)

  // Limpieza al desmontar.
  useEffect(() => {
    return () => {
      reset()
    }
  }, [reset])

  // Cerrar/recargar con cambios sin guardar (cola o campos inválidos): el
  // browser pregunta antes. Y al volver a la pestaña (sesión renovada en otra,
  // red de vuelta) se reintenta el autosave sin esperar el backoff.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const s = useDraftStore.getState()
      if (s.pendingChanges.length === 0 && s.invalidChanges.length === 0) return
      e.preventDefault()
      e.returnValue = ''
    }
    const onBack = () => {
      const s = useDraftStore.getState()
      if (document.visibilityState === 'hidden') return
      if ((s.syncStatus === 'auth' || s.syncStatus === 'offline') && s.pendingChanges.length > 0) {
        void s.flush()
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('focus', onBack)
    document.addEventListener('visibilitychange', onBack)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('focus', onBack)
      document.removeEventListener('visibilitychange', onBack)
    }
  }, [])

  // Cerrar el modal y activar un borrador: la URL refleja el draft activo.
  const openDraft = useCallback(
    (draftId: string) => {
      setShowStartModal(false)
      setCreateError(null)
      recordarEventoDelBorrador(draftId, evento)
      router.replace(rutaDelBorrador(draftId, evento))
      setActiveDraftId(draftId)
    },
    [router, evento],
  )

  const runCreation = useCallback(
    async (create: () => Promise<Pick<DraftRecord, 'id'>>, fallbackMessage: string, setup?: PendingSetup['partial']) => {
      setCreating(true)
      setCreateError(null)
      try {
        const draft = await create()
        if (!montado.current) return
        pendingSetup.current = setup ? { draftId: draft.id, partial: setup } : null
        openDraft(draft.id)
      } catch (err: unknown) {
        setCreateError(err instanceof Error ? err.message : fallbackMessage)
        setShowStartModal(true)
      } finally {
        setCreating(false)
      }
    },
    [openDraft],
  )

  /** El borrador abierto, si sigue en blanco: «desde cero» y las plantillas lo usan en vez de crear otro. */
  const abiertoEnBlanco = useCallback(() => {
    const { draftId, displayConfig } = useDraftStore.getState()
    return !!draftId && draftId === activeDraftId && borradorSinTocar(displayConfig)
  }, [activeDraftId])

  const startFromScratch = useCallback(async () => {
    // Con Gross ya tocado no está «desde cero»: el modo parte sin elegir.
    const { displayConfig } = useDraftStore.getState()
    if (abiertoEnBlanco() && displayConfig && modoSinElegir(displayConfig)) return setShowStartModal(false)
    return runCreation(createDraft, 'Error creando draft')
  }, [runCreation, abiertoEnBlanco])

  const startFromTemplate = useCallback(async (template: TournamentTemplate) => {
    const { config, applyChange } = useDraftStore.getState()
    if (config && abiertoEnBlanco()) {
      applyChange(templateToPartial(template, config), 'manual')
      return setShowStartModal(false)
    }
    return runCreation(createDraft, 'Error creando draft', (c) => templateToPartial(template, c))
  }, [runCreation, abiertoEnBlanco])

  const startJuntoAlPrimero = useCallback(async () => {
    if (evento?.paso !== 'segundo') return runCreation(createDraft, 'Error creando draft')
    const primero = evento.primero
    return runCreation(createDraft, 'Error creando draft', (config) => configJuntoAlPrimero(primero, config))
  }, [runCreation, evento])

  const duplicateFromTournament = useCallback(
    (tournamentId: string) =>
      runCreation(async () => {
        const borrador = await duplicateDraftFromTournament(tournamentId)
        recordarOrigenDelBorrador(borrador.id, tournamentId)
        return borrador
      }, 'Error duplicando torneo'),
    [runCreation],
  )

  // El arranque directo corre una sola vez por montaje (StrictMode repite los effects; una creación no se repite).
  const arrancado = useRef(false)
  useEffect(() => {
    if (arrancado.current || initialDraftId || !arranque) return
    arrancado.current = true
    if (arranque.tipo === 'repetir') {
      void duplicateFromTournament(arranque.torneoId)
      return
    }
    const { borradorId } = arranque
    // El que se reusa pudo abrirse antes dentro de un evento: suelto, no vuelve a él.
    if (borradorId && !evento) olvidarEventoDelBorrador(borradorId)
    const crear = borradorId ? async () => ({ id: borradorId }) : createDraft
    const primero = arranque.tipo === 'junto' && evento?.paso === 'segundo' ? evento.primero : null
    void runCreation(crear, 'Error creando draft', primero ? (config) => configJuntoAlPrimero(primero, config) : undefined)
  }, [initialDraftId, arranque, evento, duplicateFromTournament, runCreation])

  const verOtrasFormas = useCallback(async () => {
    // Lo escrito se guarda antes: elegir otra forma abre otro borrador y este sigue en Mis Torneos.
    await guardarLoEscrito()
    setCreateError(null)
    setShowStartModal(true)
  }, [])

  const volverAlBorrador = useCallback(() => setShowStartModal(false), [])

  return {
    activeDraftId,
    loading,
    loadError,
    showStartModal,
    creating,
    startFromScratch,
    startFromTemplate,
    duplicateFromTournament,
    startJuntoAlPrimero,
    resumeDraft: openDraft,
    verOtrasFormas,
    volverAlBorrador: loadedActive && !loaded.error ? volverAlBorrador : undefined,
  }
}
