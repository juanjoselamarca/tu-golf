'use client'

// «Hoy juegas» del Inicio: con sesión, los torneos de hoy del usuario como entradas (`entradasDeHoy`). Sin sesión no
// lee nada. Mientras carga, o si la lectura falla (se reporta), no hay entradas: el Inicio se ve igual que sin torneo.

import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { fetchTorneosDeHoy } from '@/lib/data/hoy-juegas'
import { entradasDeHoy, type EntradaDeHoy } from '@/golf/torneo/hoy-juegas'

const SIN_ENTRADAS: EntradaDeHoy[] = []

export function useHoyJuegas(): EntradaDeHoy[] {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [leido, setLeido] = useState<{ userId: string; entradas: EntradaDeHoy[] } | null>(null)

  useEffect(() => {
    if (!userId) return
    let vigente = true
    fetchTorneosDeHoy(createClient(), userId)
      .then((torneos) => {
        if (vigente) setLeido({ userId, entradas: entradasDeHoy(torneos, new Date()) })
      })
      .catch((err) => {
        void captureError(err, { context: 'inicio.hoy_juegas', level: 'warning' })
      })
    return () => {
      vigente = false
    }
  }, [userId])

  // Lo leído es de quien tenía la sesión: si cambió (salió, entró otro), no se muestra.
  return leido && leido.userId === userId ? leido.entradas : SIN_ENTRADAS
}
