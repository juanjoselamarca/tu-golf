import type { SupabaseClient } from '@supabase/supabase-js'

/** Lo que necesita el preview del link compartido (`/torneo/[slug]` → metadata). */
export interface TorneoParaMetadata {
  id: string
  name: string
  format: string
  status: string
  date_start: string | null
  date_end: string | null
  courses: { nombre: string; fedegolf_club_id: number | null } | null
  /** La tabla es `players`. NO existe `tournament_players` — pedirla devolvía
   *  PGRST200 y tumbaba TODO el metadata al fallback genérico (bug 20-jul).
   *  `status` para contar solo inscritos aprobados (`contarInscritos`). */
  players: { status: string | null }[]
}

export async function fetchTorneoParaMetadata(
  supabase: SupabaseClient,
  slug: string,
): Promise<TorneoParaMetadata | null> {
  const { data } = await supabase
    .from('tournaments')
    .select('id, name, format, status, date_start, date_end, courses(nombre, fedegolf_club_id), players(status)')
    .eq('slug', slug)
    .single<TorneoParaMetadata>()
  return data ?? null
}
