/**
 * A qué torneo pertenece cada ronda del feed público (`/api/en-vivo`). Una ronda de torneo es la tarjeta de UN grupo
 * o match: el feed las junta en una sola tarjeta por torneo que lleva a su marcador, en vez de N tarjetas sueltas sin
 * nombre ni equipos (revisión del espectador, LB Open 10-dic).
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export interface TorneoDeLaRonda {
  slug: string
  nombre: string
  /** El formato del torneo, no el de la tarjeta: un grupo impar de una copa anota en stroke play. Null si no lo trae. */
  formato: string | null
}

/** Mapa ronda → torneo. Las rondas libres (sin torneo) no aparecen. Lanza si falla la lectura. */
export async function torneosDeLasRondas(supabase: SupabaseClient, rondaIds: readonly string[]): Promise<Map<string, TorneoDeLaRonda>> {
  const mapa = new Map<string, TorneoDeLaRonda>()
  if (rondaIds.length === 0) return mapa
  const { data: grupos, error } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id, tournament_id')
    .in('ronda_libre_id', [...rondaIds])
  if (error) throw new Error(error.message)
  const filas = (grupos ?? []) as Array<{ ronda_libre_id: string | null; tournament_id: string | null }>
  const torneoIds = [...new Set(filas.map((g) => g.tournament_id).filter((id): id is string => !!id))]
  if (torneoIds.length === 0) return mapa
  const { data: torneos, error: errTorneos } = await supabase
    .from('tournaments')
    .select('id, slug, name, format')
    .in('id', torneoIds)
  if (errTorneos) throw new Error(errTorneos.message)
  const porId = new Map(((torneos ?? []) as Array<{ id: string; slug: string | null; name: string | null; format: string | null }>)
    .filter((t) => t.slug)
    .map((t) => [t.id, { slug: t.slug as string, nombre: t.name?.trim() || 'Torneo', formato: t.format ?? null }]))
  for (const g of filas) {
    const torneo = g.ronda_libre_id && g.tournament_id ? porId.get(g.tournament_id) : undefined
    if (torneo) mapa.set(g.ronda_libre_id as string, torneo)
  }
  return mapa
}

/** Días hacia atrás que un torneo «en juego» sigue en el feed: un torneo que nadie cerró no queda ahí para siempre. */
const DIAS_DE_UN_TORNEO_EN_JUEGO = 1

/**
 * Rondas de los torneos en juego (`in_progress`, con fecha de hoy o de ayer). El feed corta las rondas a las 6 h de
 * creadas, pero las tarjetas de un torneo nacen al «Iniciar», no al primer golpe: un torneo que se inicia a las 8:00
 * desaparecía del feed a las 14:00 con grupos todavía en cancha (revisión del espectador, LB Open 10-dic). Estas
 * rondas entran sin ese corte. Lanza si falla la lectura.
 */
export async function rondasDeTorneosEnJuego(supabase: SupabaseClient, hoy: Date = new Date()): Promise<string[]> {
  const desde = new Date(hoy.getTime() - (DIAS_DE_UN_TORNEO_EN_JUEGO + 1) * 86_400_000).toISOString().slice(0, 10)
  const { data: torneos, error } = await supabase
    .from('tournaments')
    .select('id')
    .eq('status', 'in_progress')
    .gte('date_start', desde)
  if (error) throw new Error(error.message)
  const ids = ((torneos ?? []) as Array<{ id: string }>).map((t) => t.id)
  if (ids.length === 0) return []
  const { data: grupos, error: errGrupos } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id')
    .in('tournament_id', ids)
  if (errGrupos) throw new Error(errGrupos.message)
  return [...new Set(((grupos ?? []) as Array<{ ronda_libre_id: string | null }>).map((g) => g.ronda_libre_id).filter((id): id is string => !!id))]
}
