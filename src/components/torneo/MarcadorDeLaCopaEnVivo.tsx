'use client'

// Marcador de la copa (Ryder del LB Open) en la portada del evento, al día: consulta el mismo `/live` público y
// cacheado del en vivo (polling, nunca Realtime: incidente Leones 04-oct) y pinta las tiras de los dos equipos.
// Mientras no hay una respuesta definitiva reserva el alto completo del marcador, tiras + leyenda (sin salto de la tarjeta):
// un fallo pasajero (`transient`) sigue reservándolo y el próximo ciclo reintenta. Si la respuesta definitiva no trae copa
// (el servidor decide `seJuegaComoCopa`) o es un error que reintentar no arregla, no se muestra nada.

import { useRef, useState } from 'react'
import { useLivePoll } from '@/hooks/ronda/useLivePoll'
import { loadTorneoEnVivo, type ResultadoTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import { INTERVALO_TORNEO_S } from '@/app/torneo/[slug]/en-vivo/use-live-scores'
import { ALTO_DEL_MARCADOR_DE_LA_COPA_PX, ALTO_TIRA_DE_LA_COPA_PX, MarcadorDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/CopaRyder'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'

/** Respuestas que deciden el marcador. `transient` no: con o sin copa previa, se espera al próximo ciclo. `sin-sesion`
 *  sí (el `/live` del torneo público no la pide: reintentar no la arregla y dejaría el hueco para siempre). */
const RESPUESTA_DEFINITIVA: ReadonlySet<ResultadoTorneoEnVivo['status']> = new Set<ResultadoTorneoEnVivo['status']>(['ok', 'not_found', 'error', 'sin-sesion'])
/** Fallos pasajeros seguidos (≈ 45 s a 15 s el ciclo) tras los que se suelta el hueco: un `/live` que falla siempre no deja
 *  dos barras grises toda la jornada. Si después llega la copa, se pinta igual. */
export const FALLOS_PASAJEROS_HASTA_SOLTAR = 3

/** `final`: la copa ya terminó (marcador final en la portada): se lee una vez, sin polling. */
export function MarcadorDeLaCopaEnVivo({ slug, final = false }: { slug: string; final?: boolean }) {
  const [copa, setCopa] = useState<CopaEnVivo | null>(null)
  const [respondio, setRespondio] = useState(false)
  const pasajerosSeguidos = useRef(0)
  useLivePoll(async () => {
    const res = await loadTorneoEnVivo(slug)
    // Un fallo conserva el último marcador bueno; uno pasajero sin marcador previo mantiene el hueco.
    if (res.status === 'ok') setCopa(res.data.copa ?? null)
    pasajerosSeguidos.current = res.status === 'transient' ? pasajerosSeguidos.current + 1 : 0
    if (RESPUESTA_DEFINITIVA.has(res.status) || pasajerosSeguidos.current >= FALLOS_PASAJEROS_HASTA_SOLTAR) setRespondio(true)
  }, { intervalMs: INTERVALO_TORNEO_S * 1000, enabled: !(final && respondio) })
  if (!respondio) {
    const hueco = { flex: 1, height: `${ALTO_TIRA_DE_LA_COPA_PX}px`, borderRadius: '14px', background: 'var(--surface-soft)' }
    return (
      <div aria-hidden data-testid="portada-marcador-cargando" style={{ height: `${ALTO_DEL_MARCADOR_DE_LA_COPA_PX}px` }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <span style={hueco} />
          <span style={hueco} />
        </div>
      </div>
    )
  }
  if (!copa?.lados || !copa.marcador) return null
  return (
    <div data-testid="portada-marcador-copa">
      <MarcadorDeLaCopa copa={copa} />
    </div>
  )
}
