// src/lib/data/tournaments/tarjetas-de-grupo.ts — Las tarjetas compartidas de cada grupo de un torneo (una ronda libre
// por grupo, la arma el inicio) para el panel del organizador: dónde se anota cada grupo.

import type { SupabaseClient } from '@supabase/supabase-js'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'

export interface TarjetaDeGrupo {
  grupoId: string
  nombre: string
  /** `tee_time` tal cual (ISO); se muestra con `horaDeSalidaEnChile`. */
  teeTime: string | null
  /** La ronda del grupo; null si el grupo todavía no tiene tarjeta. */
  rondaId: string | null
  /** Código de la URL del scorer (`/ronda-libre/<codigo>/score-grupo`). */
  codigo: string | null
  /** La tarjeta ya se cerró: se mira, no se anota. */
  cerrada: boolean
  jugadores: string[]
}

interface FilaGrupo {
  id: string
  name: string | null
  tee_time: string | null
  sort_order: number | null
  ronda_libre_id: string | null
  rondas_libres: { codigo: string | null; estado: string | null; ronda_libre_jugadores: Array<{ nombre: string | null }> | null } | null
}

/** Grupos del torneo en el orden de salida, con su tarjeta. Lanza si la lectura falla. */
export async function fetchTarjetasDeGrupo(supabase: SupabaseClient, tournamentId: string): Promise<TarjetaDeGrupo[]> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('id, name, tee_time, sort_order, ronda_libre_id, rondas_libres(codigo, estado, ronda_libre_jugadores(nombre))')
    .eq('tournament_id', tournamentId)
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as FilaGrupo[]).map((g) => ({
    grupoId: g.id,
    nombre: g.name?.trim() || 'Grupo',
    teeTime: g.tee_time,
    rondaId: g.ronda_libre_id,
    codigo: g.rondas_libres?.codigo ?? null,
    cerrada: esRondaCerrada(g.rondas_libres?.estado ?? null),
    jugadores: (g.rondas_libres?.ronda_libre_jugadores ?? []).map((j) => j.nombre?.trim() || 'Jugador'),
  }))
}
