// src/lib/data/hoy-juegas.ts
//
// Datos del «Hoy juegas» del Inicio: los torneos de hoy en que quien mira está inscrito y aprobado, con su evento y su
// salida (la suya, o la primera del torneo). La regla (qué se muestra y a qué link) es `src/golf/torneo/hoy-juegas.ts`. Lo lee el navegador con
// la sesión del usuario (RLS): la portada sigue estática para el visitante sin sesión.

import type { SupabaseClient } from '@supabase/supabase-js'
import { inscritoAprobado } from '@/golf/tournament-status'
import { TORNEO_POR_JUGAR_O_EN_JUEGO_STATUSES } from '@/golf/tournament-live-status'
import { seJuegaHoy, type TorneoDeHoy } from '@/golf/torneo/hoy-juegas'
import { fetchEventosDeLosTorneos, fetchPrimerasSalidas } from '@/lib/data/torneos-dos-formatos'
import { captureError } from '@/lib/error-tracking'

type FilaDeInscripcion = {
  id: string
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
    .select('id, status, tournaments!inner(id, slug, name, status, date_start, date_end)')
    .eq('user_id', userId)
    .in('tournaments.status', [...TORNEO_POR_JUGAR_O_EN_JUEGO_STATUSES])
  if (error) throw new Error(error.message)

  const porId = new Map<string, NonNullable<FilaDeInscripcion['tournaments']>>()
  const inscripciones: string[] = []
  for (const fila of (data ?? []) as unknown as FilaDeInscripcion[]) {
    const t = fila.tournaments
    if (!t || !inscritoAprobado(fila.status)) continue
    if (!seJuegaHoy(t, ahora)) continue
    porId.set(t.id, t)
    inscripciones.push(fila.id)
  }
  if (porId.size === 0) return []

  const ids = [...porId.keys()]
  const [eventos, salidas, misSalidas] = await Promise.all([
    fetchEventosDeLosTorneos(supabase, ids),
    fetchPrimerasSalidas(supabase, ids),
    fetchMisSalidas(supabase, inscripciones),
  ])
  const eventoDe = new Map<string, { slug: string; nombre: string }>()
  for (const e of eventos) {
    eventoDe.set(e.torneo_primero, { slug: e.slug, nombre: e.nombre })
    eventoDe.set(e.torneo_segundo, { slug: e.slug, nombre: e.nombre })
  }

  return ids.map((id) => {
    const t = porId.get(id)!
    return {
      ...t,
      evento: eventoDe.get(id) ?? null,
      primeraSalida: salidas.get(id) ?? null,
      tuSalida: misSalidas.get(id) ?? null,
    }
  })
}

/**
 * La hora de salida del grupo de cada inscripción (por torneo). Sin grupo o sin hora, el torneo no aparece; si falla la
 * lectura, mapa vacío (la tarjeta cae a la primera salida del torneo) y queda reportado.
 */
async function fetchMisSalidas(supabase: SupabaseClient, inscripciones: string[]): Promise<Map<string, string>> {
  const salidas = new Map<string, string>()
  if (inscripciones.length === 0) return salidas
  try {
    const { data, error } = await supabase
      .from('tournament_group_players')
      .select('tournament_groups!inner(tournament_id, tee_time)')
      .in('player_id', inscripciones)
    if (error) throw error
    type Fila = { tournament_groups: { tournament_id: string | null; tee_time: string | null } | null }
    for (const f of (data ?? []) as unknown as Fila[]) {
      const g = f.tournament_groups
      if (!g?.tournament_id || !g.tee_time || Number.isNaN(Date.parse(g.tee_time))) continue
      const previa = salidas.get(g.tournament_id)
      if (!previa || Date.parse(g.tee_time) < Date.parse(previa)) salidas.set(g.tournament_id, g.tee_time)
    }
  } catch (error) {
    void captureError(error, { context: 'inicio.hoy_juegas.mis_salidas', level: 'warning' })
    salidas.clear()
  }
  return salidas
}
