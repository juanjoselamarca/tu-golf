// src/lib/data/nuevo-torneo.ts
//
// Lecturas de la pantalla «Nuevo torneo» (`/organizador/nuevo`): canchas con su aptitud, borradores recientes,
// torneos previos para duplicar y, en un «Evento de dos formatos», el primer torneo del evento. Sacadas de la página
// (el que toca, ordena) al sumar el evento.

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  aptitudDeCatalogo,
  fetchTeesParaAptitud,
  COLUMNAS_APTITUD_COURSES,
  type CourseRowParaAptitud,
} from '@/lib/data/course-aptitud'
import { captureError } from '@/lib/error-tracking'
import type { CourseOption, DraftSummary, TournamentSummary } from '@/app/organizador/nuevo/types'
import type { PrimerTorneoDelEvento } from '@/app/organizador/nuevo/evento-nuevo'

export interface DatosDelNuevoTorneo {
  courses: CourseOption[]
  drafts: DraftSummary[]
  tournaments: TournamentSummary[]
}

export async function fetchDatosDelNuevoTorneo(supabase: SupabaseClient, userId: string): Promise<DatosDelNuevoTorneo> {
  const [coursesRes, teesRes, draftsRes, tournamentsRes] = await Promise.all([
    // par_total + course_rating viajan en la MISMA consulta que ya se hacía:
    // el guardarrail no agrega un round-trip a la carga del wizard.
    supabase.from('courses').select(`id, nombre, ciudad, ${COLUMNAS_APTITUD_COURSES}`).order('nombre'),
    fetchTeesParaAptitud(supabase),
    supabase
      .from('tournament_drafts')
      .select('id, name, updated_at')
      .eq('owner_id', userId)
      .eq('status', 'draft')
      .order('updated_at', { ascending: false })
      .limit(5),
    supabase
      .from('tournaments')
      .select('id, name, slug, format, date_start')
      .eq('organizer_id', userId)
      .order('date_start', { ascending: false })
      .limit(5),
  ])

  // tournament_drafts.name puede venir como columna generada (config->>name).
  // Normalizamos para que sea string siempre.
  const drafts: DraftSummary[] = (draftsRes.data ?? []).map((d) => ({
    id: d.id as string,
    name: (d.name as string | null) ?? '',
    updated_at: d.updated_at as string,
  }))

  // Aptitud de cada cancha precalculada en el servidor. Al cliente le viaja el
  // veredicto (2 booleanos + mensaje), no los ratings crudos de las ~477 filas
  // de course_tees: sólo necesita saber si puede elegirla y por qué no.
  const courseRows = (coursesRes.data ?? []) as unknown as Array<
    CourseRowParaAptitud & { nombre: string; ciudad: string | null }
  >
  const aptitudes = aptitudDeCatalogo(courseRows, teesRes)
  const courses: CourseOption[] = courseRows.map((c) => ({
    id: c.id,
    nombre: c.nombre,
    ciudad: c.ciudad,
    aptitud: aptitudes.get(c.id),
  }))

  const tournaments: TournamentSummary[] = (tournamentsRes.data ?? []).map((t) => ({
    id: t.id as string,
    name: (t.name as string) ?? '',
    format: (t.format as string) ?? '',
    date_start: (t.date_start as string) ?? '',
    slug: (t.slug as string) ?? '',
  }))

  return { courses, drafts, tournaments }
}

/**
 * El primer torneo de un «Evento de dos formatos» a partir de su slug, solo si lo organiza `userId`. null si no
 * existe, es de otro o la lectura falla (el editor sigue como un torneo suelto: el vínculo se puede hacer a mano).
 */
export async function fetchPrimerTorneoDelEvento(
  supabase: SupabaseClient,
  userId: string,
  slug: string,
): Promise<PrimerTorneoDelEvento | null> {
  const { data, error } = await supabase
    .from('tournaments')
    .select('id, slug, name, course_id, date_start, hole_count')
    .eq('slug', slug)
    .eq('organizer_id', userId)
    .maybeSingle()
  if (error) {
    void captureError(error, { context: 'organizador.nuevo.primer_torneo_del_evento', meta: { slug } })
    return null
  }
  if (!data) return null
  return {
    id: data.id as string,
    slug: data.slug as string,
    name: (data.name as string) ?? '',
    course_id: (data.course_id as string | null) ?? null,
    date_start: (data.date_start as string | null) ?? null,
    hole_count: data.hole_count === 9 ? 9 : 18,
  }
}
