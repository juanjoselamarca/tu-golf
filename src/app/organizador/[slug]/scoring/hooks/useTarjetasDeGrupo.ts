// ¿El torneo juega con tarjetas de grupo? Y si sí, cuáles son. Con tarjetas de grupo el panel de scoring del
// organizador NO anota por jugador (eso escribe en `hole_scores`, que el leaderboard no lee: LB-12): lleva a la
// tarjeta de cada grupo, donde el organizador anota como creador de la ronda (`puede_anotar_ronda`).

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'
import { fetchTarjetasDeGrupo, type TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

export type EstadoTarjetasDeGrupo =
  | { estado: 'cargando' }
  | { estado: 'error' }
  | { estado: 'listo'; porGrupos: boolean; tarjetas: TarjetaDeGrupo[]; userId: string | null }

export interface UseTarjetasDeGrupoReturn {
  lectura: EstadoTarjetasDeGrupo
  reintentar: () => void
}

export function useTarjetasDeGrupo(tournamentId: string | null | undefined): UseTarjetasDeGrupoReturn {
  const [lectura, setLectura] = useState<EstadoTarjetasDeGrupo>({ estado: 'cargando' })
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (!tournamentId) return
    let cancelado = false
    setLectura({ estado: 'cargando' })
    const supabase = createClient()
    Promise.all([fetchTarjetasDeGrupo(supabase, tournamentId), supabase.auth.getSession()])
      .then(([tarjetas, { data: { session } }]) => {
        if (cancelado) return
        setLectura({
          estado: 'listo',
          porGrupos: juegaConTarjetasDeGrupo(tarjetas.map((t) => ({ ronda_libre_id: t.rondaId }))),
          tarjetas,
          userId: session?.user.id ?? null,
        })
      })
      .catch((err) => {
        if (cancelado) return
        void captureError(err, { context: 'organizador.scoring.tarjetas-de-grupo', meta: { tournamentId } })
        setLectura({ estado: 'error' })
      })
    return () => { cancelado = true }
  }, [tournamentId, nonce])

  const reintentar = useCallback(() => setNonce((n) => n + 1), [])
  return { lectura, reintentar }
}
