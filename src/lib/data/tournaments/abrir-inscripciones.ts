// src/lib/data/tournaments/abrir-inscripciones.ts
//
// «Abrir inscripciones» (borrador → abierto) desde el cliente — fuente ÚNICA del pedido. La usan la barra del panel del
// torneo (`useTournamentLifecycle`) y el panel del evento (`useAbrirInscripciones`). Va por el orquestador /api/game,
// que valida al organizador en el servidor y delega en lifecycle.openTournament: abrir expone el torneo públicamente,
// así que no hay update directo desde el cliente.

import { fetchJsonConPlazo, JsonInvalidoError } from '@/lib/red/fetch-json-con-plazo'
import { PLAZO_GUARDADO_MS } from '@/lib/red/plazos'
import { captureError } from '@/lib/error-tracking'

export type ResultadoDeAbrir = { ok: true } | { ok: false; titulo: string; texto: string }

const NO_SE_PUDO = 'No se pudieron abrir las inscripciones.'

/** Pide abrir y traduce la respuesta a lo que se le dice al organizador. No lanza. */
export async function abrirInscripcionesDelTorneo(torneoId: string): Promise<ResultadoDeAbrir> {
  try {
    const { res, json } = await fetchJsonConPlazo(
      '/api/game',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open_inscriptions', tournament_id: torneoId }),
      },
      PLAZO_GUARDADO_MS,
      { leerCuerpoSiNoOk: true },
    )
    if (res.ok) return { ok: true }
    const error = (json as { error?: unknown } | null)?.error
    return { ok: false, titulo: 'Error', texto: typeof error === 'string' && error ? error : NO_SE_PUDO }
  } catch (err) {
    // Llegó una respuesta que no es JSON (una página de error del servidor): no es falta de señal.
    if (err instanceof JsonInvalidoError) {
      void captureError(err, { context: 'organizador.abrir_inscripciones', level: 'error', meta: { torneoId } })
      return { ok: false, titulo: 'Error', texto: NO_SE_PUDO }
    }
    void captureError(err, { context: 'organizador.abrir_inscripciones', level: 'warning', meta: { torneoId } })
    return { ok: false, titulo: 'Sin conexión', texto: `${NO_SE_PUDO} Revisa tu conexión e intenta de nuevo.` }
  }
}
