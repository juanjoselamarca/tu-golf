'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { fetchEventoDelTorneo } from '@/lib/data/torneos-dos-formatos'
import { portadaCompartible } from '@/golf/torneo/dos-formatos'
import { payloadParaSeguirElEvento } from '@/lib/torneo/compartir-el-evento'
import { enlacesDeRondaLibre, enlacesDeTorneo, type EnlacesDeLaRonda } from '@/components/ronda/OpcionesParaCompartir'
import { captureError } from '@/lib/error-tracking'
import { conTimeout, TiempoAgotadoError } from '@/lib/red/con-timeout'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'

/** Lo que el botón de compartir del scorer sabe del torneo de la tarjeta (`TorneoDeLaTarjetaEnElScorer`). */
export interface TorneoQueSeComparte {
  slug: string
  nombre: string
  torneoId?: string
}

/** El evento del torneo, si su portada ya se puede compartir (`portadaCompartible`). */
export interface EventoQueSeComparte {
  slug: string
  nombre: string
}

export interface LoQueSeComparte {
  /** El texto de la hoja (`CompartirEnJuego`): «tu ronda» no calza en la tarjeta de un torneo. */
  de: 'ronda' | 'torneo'
  enlaces: EnlacesDeLaRonda
}

/**
 * Qué comparte el scorer (inbox 10-dic: en el Ryder de prueba compartía la ronda suelta, un link que nadie de afuera
 * entiende). Tarjeta de un torneo de un evento con la portada pública → la portada del evento; si no (torneo suelto, o
 * la portada aún no se abre o no se pudo leer) → la ficha del torneo. Ronda libre → la ronda, como siempre. Pura.
 */
export function loQueComparteElScorer(
  codigo: string,
  torneo: TorneoQueSeComparte | null | undefined,
  evento: EventoQueSeComparte | null,
  { unCelularPorEquipo }: { unCelularPorEquipo: boolean },
): LoQueSeComparte {
  if (!torneo) return { de: 'ronda', enlaces: enlacesDeRondaLibre(codigo, { conJugar: false, unCelularPorEquipo }) }
  if (evento) return { de: 'torneo', enlaces: { seguir: payloadParaSeguirElEvento(evento) } }
  return { de: 'torneo', enlaces: enlacesDeTorneo(torneo.slug, torneo.nombre) }
}

/**
 * `loQueComparteElScorer` con el evento leído una vez, en segundo plano: el botón nunca espera la red. Mientras tanto
 * (o sin señal) comparte la ficha del torneo, que también lleva al evento.
 */
export function useCompartirDelScorer(
  codigo: string,
  torneo: TorneoQueSeComparte | null | undefined,
  opciones: { unCelularPorEquipo: boolean },
): LoQueSeComparte {
  const torneoId = torneo?.torneoId
  const [leido, setLeido] = useState<{ torneoId: string; evento: EventoQueSeComparte | null } | null>(null)
  useEffect(() => {
    if (!torneoId) return
    let vigente = true
    conTimeout(fetchEventoDelTorneo(createClient(), torneoId), PLAZO_CARGA_SCORER_MS)
      .then(e => {
        if (!vigente) return
        const evento = e && portadaCompartible(e.primero, e.segundo) ? { slug: e.slug, nombre: e.nombre } : null
        setLeido({ torneoId, evento })
      })
      .catch((err: unknown) => {
        // Sin señal en la cancha es lo normal: no se reporta. Un error de la base sí.
        if (err instanceof TiempoAgotadoError) return
        void captureError(err, { context: 'scorer.compartir.evento-del-torneo', level: 'warning', meta: { torneo: torneoId } })
      })
    return () => { vigente = false }
  }, [torneoId])
  const evento = leido && leido.torneoId === torneoId ? leido.evento : null
  return loQueComparteElScorer(codigo, torneo, evento, opciones)
}
