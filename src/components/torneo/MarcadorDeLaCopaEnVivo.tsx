'use client'

// Marcador de la copa (Ryder del LB Open) en la portada del evento, al día: consulta el mismo `/live` público y
// cacheado del en vivo (polling, nunca Realtime: incidente Leones 04-oct) y pinta las tiras de los dos equipos.
// Mientras no hay respuesta, o si el torneo no trae copa (el servidor decide `seJuegaComoCopa`), no se muestra nada:
// la tarjeta del torneo sigue con sus botones.

import { useState } from 'react'
import { useLivePoll } from '@/hooks/ronda/useLivePoll'
import { loadTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import { INTERVALO_TORNEO_S } from '@/app/torneo/[slug]/en-vivo/use-live-scores'
import { MarcadorDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/CopaRyder'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'

export function MarcadorDeLaCopaEnVivo({ slug }: { slug: string }) {
  const [copa, setCopa] = useState<CopaEnVivo | null>(null)
  useLivePoll(async () => {
    const res = await loadTorneoEnVivo(slug)
    // Un fallo conserva el último marcador bueno.
    if (res.status === 'ok') setCopa(res.data.copa ?? null)
  }, { intervalMs: INTERVALO_TORNEO_S * 1000 })
  if (!copa?.lados || !copa.marcador) return null
  return (
    <div data-testid="portada-marcador-copa">
      <MarcadorDeLaCopa copa={copa} />
    </div>
  )
}
