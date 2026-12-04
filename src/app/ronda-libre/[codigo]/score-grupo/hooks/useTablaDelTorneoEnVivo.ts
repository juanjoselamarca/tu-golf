'use client'

import { useCallback, useRef, useState } from 'react'
import { useLivePoll } from '@/hooks/ronda/useLivePoll'
import { loadTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import { armadoMostrado, esArmadoMasViejo } from '@/lib/data/tournaments/frescura-en-vivo'
import { INTERVALO_TORNEO_S } from '@/app/torneo/[slug]/en-vivo/use-live-scores'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'

export type TablaDelTorneo =
  | { estado: 'cargando' }
  /** Nunca hubo una respuesta buena (o el torneo no se encuentra): se dice, nunca una tabla vacía muda. */
  | { estado: 'sin_tabla' }
  | {
      estado: 'ok'; teams: TorneoEnVivo['teams']; holeCount: number; equiposNoDisponibles: boolean; armadoEn: number
      /** Marcador de la copa (Ryder): el tablero del anotador lo muestra con `CopaRyder`. Ausente = el torneo no es copa. */
      copa?: TorneoEnVivo['copa']
    }

/**
 * Pestaña «Leaderboard» del scorer en la tarjeta de un torneo (LB-15): TODAS las parejas del torneo, de la MISMA fuente
 * que el espectador (`/api/torneo/[slug]/live`, que el CDN cachea: 16 anotadores ≈ 1 armado cada 10 s). Antes la
 * pestaña armaba la tabla con los equipos de su propia ronda libre y, como cada salida es su propia ronda, la pareja no
 * veía a los rivales. Solo polling (incidente Los Leones 04-oct: nada de Realtime). `useLivePoll` no consulta con la
 * pestaña en segundo plano, consulta al volver y nunca solapa. Una respuesta fallida conserva la última tabla buena.
 */
export function useTablaDelTorneoEnVivo(slug: string, activa: boolean): TablaDelTorneo {
  const [tabla, setTabla] = useState<TablaDelTorneo>({ estado: 'cargando' })
  /** `armadoEn` de la tabla en pantalla; nunca baja (el CDN puede servir un armado anterior). */
  const armadoEnPantalla = useRef<number | null>(null)
  const poll = useCallback(async () => {
    const res = await loadTorneoEnVivo(slug)
    if (res.status !== 'ok') {
      setTabla(prev => (prev.estado === 'ok' ? prev : { estado: 'sin_tabla' }))
      return
    }
    const { data } = res
    if (esArmadoMasViejo(armadoEnPantalla.current, data.armadoEn)) return
    armadoEnPantalla.current = armadoMostrado(armadoEnPantalla.current, data.armadoEn)
    // Respuesta degradada (el servidor no pudo armar la tabla de equipos): se conserva la última buena.
    setTabla(prev => data.equiposNoDisponibles && prev.estado === 'ok'
      ? { ...prev, equiposNoDisponibles: true, copa: data.copa ?? prev.copa }
      : {
          estado: 'ok', teams: data.teams, holeCount: data.tournament.hole_count,
          equiposNoDisponibles: !!data.equiposNoDisponibles, armadoEn: Date.now() - res.edadSegundos * 1000,
          copa: data.copa,
        })
  }, [slug])
  useLivePoll(poll, { intervalMs: INTERVALO_TORNEO_S * 1000, enabled: activa, immediate: true })
  return tabla
}
