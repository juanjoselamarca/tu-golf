'use client'

// src/app/organizador/nuevo/hooks/useDraftActions.ts
//
// Acciones del editor sobre el borrador activo:
// - `applyChangeManual`: firma simple (Partial<TournamentConfig>) que esperan
//   las secciones del formulario.
// - `applyAssistantConfig`: el asistente IA ya persistió server-side; el store
//   toma la config resultante.
// - `createTournament`: flushea el autosave y convierte el borrador en torneo. En un «Evento de dos formatos», el
//   primero lleva al editor del segundo y el segundo queda vinculado al primero (el primero arriba en la portada).

import { useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { selectRejectionMessage, useDraftStore } from '@/lib/draft/store'
import { createTournamentFromDraft } from '@/lib/data/tournament-drafts'
import type { TournamentConfig, TournamentConfigPartial } from '@/lib/draft/types'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { PLAZO_DOS_FORMATOS_MS } from '@/lib/red/plazos'
import { captureError } from '@/lib/error-tracking'
import { cuerpoParaUnir, rutaApiDosFormatos, rutaDelPanelParaUnir } from '@/lib/dos-formatos-cliente'
import { avisoTrasCrear, rutaDelSegundoTorneo, type EventoNuevo } from '../evento-nuevo'
import { addToast } from '@/hooks/useToast'
import { eventoRecordadoDelBorrador, olvidarEventoDelBorrador, rutaDelBorradorEnSuEvento } from '../evento-del-borrador'
import { parametroDelOrigen } from '../origen-del-borrador'
import { rutaPanelDelEvento, rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'

export type ApplyChangeManual = (partial: TournamentConfigPartial) => void

export type ApplyAssistantConfig = (
  partial: TournamentConfigPartial,
  nextConfig: TournamentConfig,
  explanation: string,
  needsConfirmation: string[],
  version: number,
) => void

export interface DraftActions {
  applyChangeManual: ApplyChangeManual
  applyAssistantConfig: ApplyAssistantConfig
  createTournament: () => Promise<void>
  /** Salida garantizada del estado inválido/rechazado: vuelve a lo guardado. */
  discardUnsaved: () => Promise<void>
}

/**
 * Vincula el segundo torneo recién creado (`slug`) con el primero del evento. Un fallo no frena nada (el torneo ya
 * existe): queda registrado y el panel se abre con la unión pendiente marcada, que lo avisa y la deja a un toque.
 * Unidos, devuelve el slug del evento (para abrir su panel) si la respuesta lo trae.
 */
export async function vincularAlPrimeroDelEvento(
  slug: string,
  evento: Extract<EventoNuevo, { paso: 'segundo' }>,
): Promise<{ unidos: false } | { unidos: true; slugDelEvento: string | null }> {
  try {
    const { res, json } = await fetchJsonConPlazo(
      rutaApiDosFormatos(slug),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: cuerpoParaUnir({ otroTorneoId: evento.primero.id, nombre: evento.nombre, esteArriba: false }),
      },
      PLAZO_DOS_FORMATOS_MS,
      { leerCuerpoSiNoOk: true },
    )
    if (res.ok) {
      const slugDelEvento = (json as { vinculo?: { slug?: unknown } | null } | null)?.vinculo?.slug
      return { unidos: true, slugDelEvento: typeof slugDelEvento === 'string' && slugDelEvento ? slugDelEvento : null }
    }
    // Esperables, no fallas: el torneo ya tenía muchos admins o uno de los dos ya empezó (el panel lo explica).
    const codigo = (json as { error?: unknown } | null)?.error
    if (codigo === 'tope_admins' || codigo === 'empezado') return { unidos: false }
    void captureError(new Error(`vincular evento nuevo: ${res.status}`), { context: 'organizador.nuevo.vincular_evento', meta: { slug } })
  } catch (err) {
    void captureError(err, { context: 'organizador.nuevo.vincular_evento', meta: { slug } })
  }
  return { unidos: false }
}

export function useDraftActions(evento: EventoNuevo | null = null): DraftActions {
  const router = useRouter()
  const applyChange = useDraftStore((s) => s.applyChange)
  const applyServerConfig = useDraftStore((s) => s.applyServerConfig)

  const applyChangeManual = useCallback<ApplyChangeManual>(
    (partial) => {
      applyChange(partial, 'manual')
    },
    [applyChange],
  )

  // El server ya merged y devolvió la versión final. El store toma esa config
  // SIN pisar lo que el organizador tenga a medio escribir (cambios pendientes
  // van encima) y la descarta si es más vieja que lo que ya guardó.
  const applyAssistantConfig = useCallback<ApplyAssistantConfig>(
    (_partial, nextConfig, _explanation, _needsConfirmation, version) => {
      applyServerConfig(nextConfig, version)
    },
    [applyServerConfig],
  )

  const createTournament = useCallback(async () => {
    const store = useDraftStore.getState()
    if (!store.draftId) return
    // Un borrador de un evento abierto sin él (la redirección todavía no llega): no se crea suelto; vuelve al evento.
    if (!evento) {
      const recordado = eventoRecordadoDelBorrador(store.draftId)
      if (recordado) {
        router.replace(rutaDelBorradorEnSuEvento(store.draftId, recordado))
        return
      }
    }
    // Asegurar que el último cambio esté flushed antes de crear. Si el autosave
    // no pudo confirmar (sin red, conflicto), el torneo se crearía con la config
    // vieja del server: mejor frenar y decirlo.
    await store.flush()
    const after = useDraftStore.getState()
    if (after.invalidChanges.length > 0) {
      // Hay campos en pantalla que no pasan el schema: no están guardados.
      throw new Error(`Hay campos por corregir: ${after.invalidChanges.map((i) => i.message).join('; ')}`)
    }
    const rejection = selectRejectionMessage(after)
    if (rejection) {
      // El server rechazó un cambio: el motivo es del server, no de la red.
      throw new Error(rejection)
    }
    if (after.pendingChanges.length > 0) {
      throw new Error(
        after.syncStatus === 'auth'
          ? 'Tu sesión expiró. Vuelve a iniciar sesión e intenta de nuevo.'
          : 'No se pudieron guardar los últimos cambios. Revisa tu conexión e intenta de nuevo.',
      )
    }
    // Desde acá ningún autosave cruza la conversión: un PATCH al borrador ya
    // convertido vuelve 409 y el editor mostraba «ya no es un borrador» +
    // «Descartar 1 cambio» antes de navegar (LB-19).
    after.pausarAutosave()
    const draftId = store.draftId
    // Si mientras tanto el editor se montó sobre otro borrador, la respuesta
    // de este no lo toca.
    const sigueEsteBorrador = () => useDraftStore.getState().draftId === draftId
    let slug: string
    try {
      ;({ slug } = await createTournamentFromDraft(draftId))
    } catch (err) {
      if (sigueEsteBorrador()) useDraftStore.getState().reanudarAutosave()
      throw err
    }
    // El borrador ya es torneo: lo persistido en este navegador deja de tener
    // sentido (es el único momento, junto con "Descartar", en que se borra) y
    // el store no guarda más.
    if (sigueEsteBorrador()) useDraftStore.getState().cerrarBorrador()
    olvidarEventoDelBorrador(draftId)
    // El aviso vive en el store global de avisos (el contenedor está en el layout): sobrevive a la navegación.
    const avisar = (unidos = false) => {
      const { titulo, texto } = avisoTrasCrear(evento, unidos)
      addToast({ type: 'success', title: titulo, message: texto, duration: 6000 })
    }
    if (evento?.paso === 'primero') {
      avisar()
      router.push(rutaDelSegundoTorneo(evento.nombre, slug))
      return
    }
    if (evento?.paso === 'segundo') {
      const vinculo = await vincularAlPrimeroDelEvento(slug, evento)
      avisar(vinculo.unidos)
      // Unidos: el panel del evento, con los dos torneos juntos (Juanjo 9-dic: «nunca he podido ver el panel del
      // evento»). Sin el slug del evento en la respuesta, Preparar del torneo, donde está la tarjeta del otro formato.
      // Sin unir, ese mismo Preparar con el aviso y la unión lista.
      const alPanelDelEvento = vinculo.unidos && vinculo.slugDelEvento ? rutaPanelDelEvento(vinculo.slugDelEvento) : null
      router.push(alPanelDelEvento
        ?? (vinculo.unidos
          ? rutaPanelDelTorneo(slug, 'preparar')
          : rutaDelPanelParaUnir(slug, { otroTorneoId: evento.primero.id, nombre: evento.nombre })))
      return
    }
    avisar()
    // Lo que sigue a crear es la lista: el borrador abriría Preparar y habría que cambiar de pestaña para pegarla.
    // Repetido de otro, el panel ofrece primero traer a los de ese.
    router.push(rutaPanelDelTorneo(slug, 'inscritos') + parametroDelOrigen(draftId))
  }, [router, evento])

  const discardUnsaved = useCallback(() => useDraftStore.getState().discardUnsaved(), [])

  return { applyChangeManual, applyAssistantConfig, createTournament, discardUnsaved }
}
