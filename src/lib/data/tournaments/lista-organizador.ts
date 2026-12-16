// Datos de "Mis Torneos" (/organizador). Antes vivían inline en la página.
import type { SupabaseClient } from '@supabase/supabase-js'
import { contarInscritos } from '@/golf/tournament-status'
import { borradorSinTocar, nombreDelBorrador } from '@/lib/draft/borrador-sin-tocar'
import { ownedOrMemberFilter } from './access'

export interface TorneoDelOrganizador {
  id: string
  name: string
  slug: string
  format: string
  status: string
  date_start: string | null
  date_end: string | null
  hole_count: number
  /** Inscritos aprobados (`contarInscritos`), el mismo número que el panel y el cupo. */
  player_count: number
}

export interface BorradorDelOrganizador {
  id: string
  name: string | null
  updated_at: string | null
}

/** Tournaments the user organizes: owned, or where they are a member (admin). */
export async function fetchTorneosDelOrganizador(
  supabase: SupabaseClient,
  userId: string,
): Promise<TorneoDelOrganizador[]> {
  // Los inscritos van EMBEBIDOS por torneo (como Mi Golf en `cargarMiGolf`): una consulta plana a `players` con
  // `.in(ids)` la corta el tope de filas de PostgREST y el conteo saldría bajo sin aviso.
  const { data: rawTournaments } = await supabase
    .from('tournaments')
    .select('id, name, slug, format, status, date_start, date_end, hole_count, players(status)')
    .or(await ownedOrMemberFilter(supabase, userId, ['id']))
    .order('date_start', { ascending: false })

  const rows = rawTournaments ?? []
  return rows.map((t) => ({
    id: t.id as string,
    name: (t.name as string) ?? 'Sin nombre',
    slug: (t.slug as string) ?? '',
    format: (t.format as string) ?? 'stroke_play',
    status: (t.status as string | null) ?? 'draft',
    date_start: t.date_start as string | null,
    date_end: (t.date_end as string | null) ?? null,
    hole_count: (t.hole_count as number) ?? 18,
    player_count: contarInscritos(t.players as { status: string | null }[] | null),
  }))
}

/** Sus borradores con algo escrito. Los que abrió y no tocó no se listan (`borradorSinTocar`). */
export async function fetchBorradoresDelOrganizador(
  supabase: SupabaseClient,
  ownerId: string,
): Promise<BorradorDelOrganizador[]> {
  const { data } = await supabase
    .from('tournament_drafts')
    .select('id, updated_at, config')
    .eq('owner_id', ownerId)
    .eq('status', 'draft')
    .order('updated_at', { ascending: false })
    .limit(20)
  return (data ?? [])
    .filter((d) => !borradorSinTocar(d.config))
    .slice(0, 10)
    .map((d) => ({ id: d.id as string, name: nombreDelBorrador(d.config) || null, updated_at: d.updated_at as string | null }))
}
