'use client'

// Lo que la portada del evento muestra de cada torneo en juego (el marcador de la copa, quién lidera las parejas): el
// mismo `/live` público y cacheado del en vivo (polling, nunca Realtime: incidente Leones 04-oct).
//
// Lo último que se supo de cada torneo queda en memoria del navegador (por slug): al volver atrás a la portada la
// tarjeta se pinta al tiro con ese dato y el polling lo renueva. Antes cada vuelta partía de cero y el marcador del
// Ryder era dos cajas grises hasta que respondía `/live` (simulación 09-dic: parecía que se había borrado el resultado).

import { useRef, useState } from 'react'
import { useLivePoll } from '@/hooks/ronda/useLivePoll'
import { loadTorneoEnVivo, type ResultadoTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import { INTERVALO_TORNEO_S } from '@/app/torneo/[slug]/en-vivo/use-live-scores'

/** Respuestas que deciden lo que se muestra. `transient` no: con o sin dato previo, se espera al próximo ciclo. `sin-sesion`
 *  sí (el `/live` del torneo público no la pide: reintentar no la arregla y dejaría el hueco para siempre). */
const RESPUESTA_DEFINITIVA: ReadonlySet<ResultadoTorneoEnVivo['status']> = new Set<ResultadoTorneoEnVivo['status']>(['ok', 'not_found', 'error', 'sin-sesion'])
/** Fallos pasajeros seguidos (≈ 45 s a 15 s el ciclo) tras los que se suelta el hueco: un `/live` que falla siempre no deja
 *  dos barras grises toda la jornada. Si después llega el dato, se pinta igual. */
export const FALLOS_PASAJEROS_HASTA_SOLTAR = 3

/** Lo último definitivo de cada torneo (slug → armado; `null` = respondió sin dato). Vive mientras la pestaña viva. */
const ultimoConocido = new Map<string, TorneoEnVivo | null>()

/** Solo para pruebas: cada prueba parte sin nada guardado. */
export function olvidarLoUltimoDelEnVivo(): void {
  ultimoConocido.clear()
}

export interface EnVivoDeLaPortada {
  /** El último armado bueno (`null` sin dato). */
  data: TorneoEnVivo | null
  /** Hubo ya una respuesta definitiva (o se soltó el hueco tras fallos seguidos): sin ella, la tarjeta reserva el lugar. */
  respondio: boolean
}

/** `final`: el torneo ya terminó: se lee una vez, sin polling. */
export function useEnVivoDeLaPortada(slug: string, { final = false }: { final?: boolean } = {}): EnVivoDeLaPortada {
  const [data, setData] = useState<TorneoEnVivo | null>(() => ultimoConocido.get(slug) ?? null)
  // Con algo guardado no hay hueco que reservar; igual se consulta al montar (el guardado puede ser de antes del cierre).
  const [conGuardado] = useState(() => ultimoConocido.has(slug))
  const [respondio, setRespondio] = useState(false)
  const pasajerosSeguidos = useRef(0)
  useLivePoll(async () => {
    const res = await loadTorneoEnVivo(slug)
    // Un fallo conserva el último dato bueno; uno pasajero sin dato previo mantiene el hueco.
    if (res.status === 'ok') {
      setData(res.data)
      ultimoConocido.set(slug, res.data)
    } else if (RESPUESTA_DEFINITIVA.has(res.status) && !ultimoConocido.has(slug)) {
      ultimoConocido.set(slug, null)
    }
    pasajerosSeguidos.current = res.status === 'transient' ? pasajerosSeguidos.current + 1 : 0
    if (RESPUESTA_DEFINITIVA.has(res.status) || pasajerosSeguidos.current >= FALLOS_PASAJEROS_HASTA_SOLTAR) setRespondio(true)
  }, { intervalMs: INTERVALO_TORNEO_S * 1000, enabled: !(final && respondio) })
  return { data, respondio: respondio || conGuardado }
}
