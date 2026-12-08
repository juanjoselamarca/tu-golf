'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { fetchSlugDelEventoDelTorneo } from '@/lib/data/torneos-dos-formatos'
import { rutaDeLaPortadaParaRevisar } from '@/golf/torneo/entrada-del-evento'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'

/**
 * Adónde lleva la ✕ del scorer: en la tarjeta de un torneo que es parte de un evento (LB Open), a la portada del evento
 * (`?portada=1`: sin él, la portada devolvería al anotador directo a esta misma tarjeta); si no, a la ronda, como
 * siempre. Pura para poder probarla.
 */
export function destinoDeLaSalidaDelScorer(codigo: string, slugDelEvento: string | null): string {
  return slugDelEvento ? rutaDeLaPortadaParaRevisar(slugDelEvento) : `/ronda-libre/${codigo}`
}

/**
 * Adónde lleva la ✕ ahora (navega la pantalla, no este hook: los hooks de score-grupo no usan el router). El evento se
 * lee una vez, en segundo plano, al conocer el torneo de la tarjeta: tocar la ✕ no espera la red. Sin señal o si la
 * lectura falla, la ✕ sale a la ronda como siempre (nunca queda sin destino).
 */
export function useSalirDelScorer(codigo: string, torneoId: string | null | undefined): string {
  const [evento, setEvento] = useState<{ torneoId: string; slug: string | null } | null>(null)
  useEffect(() => {
    if (!torneoId) return
    let vigente = true
    conTimeout(fetchSlugDelEventoDelTorneo(createClient(), torneoId), PLAZO_CARGA_SCORER_MS)
      .then(slug => { if (vigente) setEvento({ torneoId, slug }) })
      .catch(() => { /* sin señal: la ✕ sale a la ronda */ })
    return () => { vigente = false }
  }, [torneoId])
  const slug = evento && evento.torneoId === torneoId ? evento.slug : null
  return destinoDeLaSalidaDelScorer(codigo, slug)
}
