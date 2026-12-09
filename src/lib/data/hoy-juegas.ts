// src/lib/data/hoy-juegas.ts
//
// Datos del «Hoy juegas» del Inicio: los torneos de hoy en que quien mira está inscrito y aprobado, con su evento y su
// primera salida. La regla (qué se muestra y a qué link) es `src/golf/torneo/hoy-juegas.ts`. Lo lee el navegador con
// la sesión del usuario (RLS): la portada sigue estática para el visitante sin sesión.

import type { SupabaseClient } from '@supabase/supabase-js'
import { inscritoAprobado } from '@/golf/tournament-status'
import { TORNEO_ACEPTA_SCORES_STATUSES } from '@/golf/tournament-live-status'
import { seJuegaHoy, type TorneoDeHoy } from '@/golf/torneo/hoy-juegas'
import { fetchEventosDeLosTorneos, fetchPrimerasSalidas } from '@/lib/data/torneos-dos-formatos'

/** Status escritos de un torneo que todavía se juega: por empezar (`open`) o en juego. */
const STATUS_POR_JUGAR_O_EN_JUEGO = ['open', ...TORNEO_ACEPTA_SCORES_STATUSES] as const

type FilaDeInscripcion = {
  status: string | null
  tournaments: {
    id: string
    slug: string
    name: string
    status: string | null
    date_start: string | null
    date_end: string | null
  } | null
}

/**
 * Los torneos de hoy (día de Chile) del usuario. Sin ninguno → lista vacía sin más lecturas. Si falla la lectura de
 * inscripciones lanza (quien llama decide); si fallan el evento o las salidas, el torneo sale igual (suelto, sin hora).
 */
export async function fetchTorneosDeHoy(supabase: SupabaseClient, userId: string, ahora: Date = new Date()): Promise<TorneoDeHoy[]> {
  const { data, error } = await supabase
    .from('players')
    .select('status, tournaments!inner(id, slug, name, status, date_start, date_end)')
    .eq('user_id', userId)
    .in('tournaments.status', [...STATUS_POR_JUGAR_O_EN_JUEGO])
  if (error) throw new Error(error.message)

  const porId = new Map<string, NonNullable<FilaDeInscripcion['tournaments']>>()
  for (const fila of (data ?? []) as unknown as FilaDeInscripcion[]) {
    const t = fila.tournaments
    if (!t || !inscritoAprobado(fila.status)) continue
    if (!seJuegaHoy(t, ahora)) continue
    porId.set(t.id, t)
  }
  if (porId.size === 0) return []

  const ids = [...porId.keys()]
  const [eventos, salidas] = await Promise.all([
    fetchEventosDeLosTorneos(supabase, ids),
    fetchPrimerasSalidas(supabase, ids),
  ])
  const eventoDe = new Map<string, { slug: string; nombre: string }>()
  for (const e of eventos) {
    eventoDe.set(e.torneo_primero, { slug: e.slug, nombre: e.nombre })
    eventoDe.set(e.torneo_segundo, { slug: e.slug, nombre: e.nombre })
  }

  return ids.map((id) => {
    const t = porId.get(id)!
    return { ...t, evento: eventoDe.get(id) ?? null, primeraSalida: salidas.get(id) ?? null }
  })
}
