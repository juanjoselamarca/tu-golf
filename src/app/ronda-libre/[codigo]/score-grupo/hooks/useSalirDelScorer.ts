'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { fetchSlugDelEventoDelTorneo } from '@/lib/data/torneos-dos-formatos'
import { rutaDeLaPortadaParaRevisar } from '@/golf/torneo/entrada-del-evento'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'

/**
 * Adónde lleva la flecha de salir del scorer: en la tarjeta de un torneo que es parte de un evento (LB Open), a la portada del evento
 * (`?portada=1`: sin él, la portada devolvería al anotador directo a esta misma tarjeta); si no, a la ronda, como
 * siempre. Pura para poder probarla. Salir con golpes sin enviar no los pierde: quedan en el respaldo del teléfono
 * y la tarjeta sigue en curso, así que la portada ofrece «Anotar …» de esta misma tarjeta; al abrirla, el scorer los
 * reenvía (lo único que los sube es el scorer de la tarjeta).
 */
export function destinoDeLaSalidaDelScorer(codigo: string, slugDelEvento: string | null): string {
  return slugDelEvento ? rutaDeLaPortadaParaRevisar(slugDelEvento) : `/ronda-libre/${codigo}`
}

/**
 * Adónde lleva la flecha de salir ahora (navega la pantalla, no este hook: los hooks de score-grupo no usan el router). El evento se
 * lee una vez, en segundo plano, al conocer el torneo de la tarjeta: tocarla no espera la red. Sin señal o si la
 * lectura falla, la flecha sale a la ronda como siempre (nunca queda sin destino).
 */
export function useSalirDelScorer(codigo: string, torneoId: string | null | undefined): string {
  const [evento, setEvento] = useState<{ torneoId: string; slug: string | null } | null>(null)
  useEffect(() => {
    if (!torneoId) return
    let vigente = true
    conTimeout(fetchSlugDelEventoDelTorneo(createClient(), torneoId), PLAZO_CARGA_SCORER_MS)
      .then(slug => { if (vigente) setEvento({ torneoId, slug }) })
      .catch(() => { /* sin señal: la flecha sale a la ronda */ })
    return () => { vigente = false }
  }, [torneoId])
  const slug = evento && evento.torneoId === torneoId ? evento.slug : null
  return destinoDeLaSalidaDelScorer(codigo, slug)
}
