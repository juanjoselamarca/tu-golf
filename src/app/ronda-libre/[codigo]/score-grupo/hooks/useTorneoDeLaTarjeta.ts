'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { fetchTorneoDeLaTarjeta, type TorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'

/** Reintentos si la base no responde (cada uno tras `ESPERA_REINTENTO_MS`). */
const REINTENTOS = 3
const ESPERA_REINTENTO_MS = 4000

/**
 * El torneo de esta tarjeta de grupo (o null: ronda libre suelta). `undefined` mientras no se sabe: el scorer se porta
 * como ronda libre (lo de siempre) hasta saberlo. Un vínculo ronda ↔ torneo no cambia durante la vuelta, así que se lee
 * una vez por ronda; si la base falla se reintenta un par de veces y se reporta.
 */
export function useTorneoDeLaTarjeta(rondaId: string | null | undefined): TorneoDeLaTarjeta | null | undefined {
  const [estado, setEstado] = useState<{ rondaId: string; torneo: TorneoDeLaTarjeta | null } | null>(null)
  useEffect(() => {
    if (!rondaId) return
    let vivo = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const leer = (intento: number) => {
      fetchTorneoDeLaTarjeta(createClient(), rondaId)
        .then(torneo => { if (vivo) setEstado({ rondaId, torneo }) })
        .catch((err: unknown) => {
          if (!vivo) return
          if (intento < REINTENTOS) { timer = setTimeout(() => leer(intento + 1), ESPERA_REINTENTO_MS); return }
          captureError(err instanceof Error ? err : new Error(String(err)), { context: 'score_grupo_torneo_de_la_tarjeta', level: 'warning' })
        })
    }
    leer(1)
    return () => { vivo = false; if (timer) clearTimeout(timer) }
  }, [rondaId])
  return estado && estado.rondaId === rondaId ? estado.torneo : undefined
}
