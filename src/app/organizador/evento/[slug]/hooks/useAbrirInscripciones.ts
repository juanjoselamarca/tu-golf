'use client'

// «Abrir inscripciones» de un torneo en borrador desde el panel del evento: la misma acción que la barra del panel del
// torneo (`open_inscriptions` de /api/game, que valida al organizador en el servidor) y los mismos avisos. Al terminar,
// relee la página para que el estado y las acciones de la tarjeta cambien.

import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { PLAZO_GUARDADO_MS } from '@/lib/red/plazos'
import { captureError } from '@/lib/error-tracking'
import { useToast } from '@/hooks/useToast'
import { avisoAlAbrirInscripciones, tituloAlAbrirInscripciones } from '@/app/organizador/[slug]/jugadores/hooks/useTournamentLifecycle'

export type ResultadoDeAbrir = { ok: true } | { ok: false; titulo: string; texto: string }

/** Llama a /api/game y traduce la respuesta a lo que se le dice al organizador. No lanza. */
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
    return { ok: false, titulo: 'Error', texto: typeof error === 'string' && error ? error : 'No se pudieron abrir las inscripciones.' }
  } catch (err) {
    void captureError(err, { context: 'organizador.evento.abrir_inscripciones', level: 'warning', meta: { torneoId } })
    return { ok: false, titulo: 'Sin conexión', texto: 'No se pudieron abrir las inscripciones. Revisa tu conexión e intenta de nuevo.' }
  }
}

/** Qué torneo se está abriendo (para «Abriendo...» en su botón) y la acción. Un toque a la vez. */
export function useAbrirInscripciones() {
  const router = useRouter()
  const { showError, showSuccess } = useToast()
  const [abriendo, setAbriendo] = useState<string | null>(null)

  const abrir = useCallback(async (torneoId: string) => {
    if (abriendo) return
    setAbriendo(torneoId)
    try {
      const r = await abrirInscripcionesDelTorneo(torneoId)
      if (!r.ok) {
        showError(r.titulo, r.texto)
        return
      }
      // En un evento inscribe el comité: «Ya puedes armar la lista».
      showSuccess(tituloAlAbrirInscripciones(true), avisoAlAbrirInscripciones(true))
      router.refresh()
    } finally {
      setAbriendo(null)
    }
  }, [abriendo, router, showError, showSuccess])

  return { abriendo, abrir }
}
