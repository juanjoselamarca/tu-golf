// src/lib/data/tournaments/panel-jugadores.ts
//
// Carga inicial del panel de jugadores del organizador
// (/organizador/[slug]/jugadores): el torneo, sus inscritos y sus categorías.
// Antes estas consultas vivían en page.tsx.

import type { SupabaseClient } from '@supabase/supabase-js'
import { listInscritosDelPanel } from './players'

const TORNEO_DEL_PANEL_SELECT = '*, courses(id, nombre, ciudad, slope_rating, course_rating, par_total)'

/**
 * Torneo por slug con su cancha, o null si no existe. Una lectura fallida LANZA: con `.single()` y el error descartado,
 * un timeout devolvía null y la página echaba al dueño a /dashboard como si el torneo no existiera.
 */
export async function fetchTorneoDelPanel<T>(supabase: SupabaseClient, slug: string): Promise<T | null> {
  const { data, error } = await supabase.from('tournaments').select(TORNEO_DEL_PANEL_SELECT).eq('slug', slug).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as T | null) ?? null
}

/** Solo el id del torneo del slug (la puerta del scoring no necesita más). null si no existe; LANZA si la lectura falla. */
export async function fetchIdDelTorneoDelPanel(supabase: SupabaseClient, slug: string): Promise<string | null> {
  const { data, error } = await supabase.from('tournaments').select('id').eq('slug', slug).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as { id: string } | null)?.id ?? null
}

/** Inscritos y categorías del torneo. Lanza si alguna consulta falla (no se muestra un panel vacío falso). */
export async function fetchInscritosYCategorias<P, C>(
  supabase: SupabaseClient,
  tournamentId: string,
): Promise<{ players: P[]; categories: C[] }> {
  const [players, { data: categories, error }] = await Promise.all([
    listInscritosDelPanel<P>(supabase, tournamentId),
    supabase.from('categories').select('id, name, handicap_min, handicap_max, default_tee_color, gender').eq('tournament_id', tournamentId),
  ])
  if (error) throw new Error(error.message)
  return { players, categories: (categories ?? []) as unknown as C[] }
}
