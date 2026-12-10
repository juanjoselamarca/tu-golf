/**
 * A qué torneo pertenece cada ronda del feed público (`/api/en-vivo`). Una ronda de torneo es la tarjeta de UN grupo
 * o match: el feed las junta en una sola tarjeta por torneo que lleva a su marcador, en vez de N tarjetas sueltas sin
 * nombre ni equipos (revisión del espectador, LB Open 10-dic).
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export interface TorneoDeLaRonda {
  slug: string
  nombre: string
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
    .select('id, slug, name')
    .in('id', torneoIds)
  if (errTorneos) throw new Error(errTorneos.message)
  const porId = new Map(((torneos ?? []) as Array<{ id: string; slug: string | null; name: string | null }>)
    .filter((t) => t.slug)
    .map((t) => [t.id, { slug: t.slug as string, nombre: t.name?.trim() || 'Torneo' }]))
  for (const g of filas) {
    const torneo = g.ronda_libre_id && g.tournament_id ? porId.get(g.tournament_id) : undefined
    if (torneo) mapa.set(g.ronda_libre_id as string, torneo)
  }
  return mapa
}
