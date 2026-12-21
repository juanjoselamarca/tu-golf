// src/lib/data/tournaments/players.ts
//
// Capa de datos para la tabla `players` (inscripciones a torneos).
// Centraliza queries que antes vivían directo en JugadoresPanel.tsx.
//
// Bug #6 inbox 25-may: agrega setPlayerTeeId para el modo manual.
//
// `categories.default_tee_color` existe desde la migración 20260925; hasta
// entonces este SELECT devolvía 42703 en prod y `listPlayers` fallaba.

import type { SupabaseClient } from '@supabase/supabase-js'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'
import { ErrorJugadorEnLaLlave, esJugadorEnLaLlave } from './llave-errores'

const PLAYERS_SELECT = `
  id, tournament_id, user_id, category_id, player_name, handicap_at_registration, status, tee_id, genero,
  profiles:profiles!players_user_id_fkey ( id, name, indice ),
  categories:categories ( id, name, default_tee_color, gender )
`

export interface PlayerRow {
  id: string
  tournament_id: string
  user_id: string | null
  category_id: string | null
  /** Nombre del invitado sin cuenta (sin `profiles`). */
  player_name: string | null
  handicap_at_registration: number | null
  status: string
  tee_id: string | null
  /** `players.genero` ('M'|'F'), congelado al inscribirse. */
  genero: string | null
  profiles: { id: string; name: string; indice: number | null } | null
  categories: { id: string; name: string; default_tee_color: string | null; gender: string | null } | null
}

export async function listPlayers(
  supabase: SupabaseClient,
  tournamentId: string
): Promise<PlayerRow[]> {
  const { data, error } = await supabase
    .from('players')
    .select(PLAYERS_SELECT)
    .eq('tournament_id', tournamentId)
  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as PlayerRow[]
}

export async function setPlayerTeeId(
  supabase: SupabaseClient,
  playerId: string,
  teeId: string | null
): Promise<void> {
  const { error } = await supabase
    .from('players')
    .update({ tee_id: teeId })
    .eq('id', playerId)
  if (error) throw new Error(error.message)
}

// NOTA: la inscripción canónica (INSERT en `players` + `rounds` + validación de
// cupo/status) vive en `./enrollPlayer.ts` (fuente única usada por los 3 caminos:
// self-service, alta registrado del organizador, alta invitado). El antiguo
/** La inscripción del visor en el torneo (o null si no está inscrito). Sesión del visor: la RLS decide qué ve. */
export async function fetchInscripcionDelVisor(
  supabase: SupabaseClient,
  tournamentId: string,
  userId: string,
): Promise<{ id: string; status: string | null } | null> {
  const { data } = await supabase
    .from('players')
    .select('id, status')
    .eq('tournament_id', tournamentId)
    .eq('user_id', userId)
    .maybeSingle()
  return (data as { id: string; status: string | null } | null) ?? null
}

/** Lo mínimo de un grupo del torneo para saber dónde anota cada jugador. */
export interface GrupoParaScorer {
  ronda_libre_id: string | null
  tournament_group_players?: Array<{ player_id: string }> | null
}

export type DestinoDelScorer = { tipo: 'torneo' } | { tipo: 'ronda'; rondaId: string } | null

/**
 * Dónde anota el jugador su tarjeta: tiene que ser la misma fuente que lee el leaderboard
 * (`/torneo/[slug]`). Con grupos de ronda libre el leaderboard lee esas rondas, así que el
 * jugador anota en la de su grupo; sin ninguna, el camino legacy (`/torneo/[slug]/score`).
 * Si el torneo usa rondas de grupo y el suyo no tiene, no hay scorer cuyo score se vea → null.
 */
export function destinoDelScorer(playerId: string, grupos: GrupoParaScorer[]): DestinoDelScorer {
  if (!juegaConTarjetasDeGrupo(grupos)) return { tipo: 'torneo' }
  const suyo = grupos.find(g => (g.tournament_group_players ?? []).some(gp => gp.player_id === playerId))
  return suyo?.ronda_libre_id ? { tipo: 'ronda', rondaId: suyo.ronda_libre_id } : null
}

/**
 * El jugador no está en ningún grupo de un torneo que juega con rondas de grupo: no tiene
 * dónde anotar (`destinoDelScorer` → null) y la causa es que falta asignarlo. Lo distingue
 * de "su grupo aún no tiene tarjeta", que es otro problema (y otro mensaje).
 */
export function inscritoSinGrupo(playerId: string, grupos: GrupoParaScorer[]): boolean {
  if (!juegaConTarjetasDeGrupo(grupos)) return false
  return !grupos.some(g => (g.tournament_group_players ?? []).some(gp => gp.player_id === playerId))
}

/**
 * Código (el de la URL del scorer) de una ronda libre en la que todavía se anota. Una ronda
 * finalizada o demo rebota del scorer a la vista de solo lectura → null.
 */
export async function fetchCodigoSiSeAnota(supabase: SupabaseClient, rondaId: string): Promise<string | null> {
  const { data } = await supabase.from('rondas_libres').select('codigo, estado, es_demo').eq('id', rondaId).maybeSingle()
  const r = data as { codigo: string | null; estado: string | null; es_demo: boolean | null } | null
  if (!r?.codigo || esRondaCerrada(r.estado) || r.es_demo) return null
  return r.codigo
}

// `inscribePlayer` de acá insertaba una columna inexistente (`profile_id`) y no
// validaba cupo — era dead code que parecía la solución correcta. Eliminado.

export async function withdrawPlayer(supabase: SupabaseClient, playerId: string): Promise<void> {
  const { error } = await supabase
    .from('players')
    .update({ status: 'withdrawn' })
    .eq('id', playerId)
  if (error) throw new Error(error.message)
}

export async function disqualifyPlayer(supabase: SupabaseClient, playerId: string): Promise<void> {
  const { error } = await supabase
    .from('players')
    .update({ status: 'disqualified' })
    .eq('id', playerId)
  if (error) throw new Error(error.message)
}

/**
 * Borra una inscripción (solo antes de que el torneo empiece: no deja historial). Si el inscrito está en la llave, la
 * base no lo deja (23503) y lanza `ErrorJugadorEnLaLlave`, con el texto para el organizador.
 */
export async function deletePlayer(supabase: SupabaseClient, playerId: string): Promise<void> {
  const { error } = await supabase.from('players').delete().eq('id', playerId)
  if (esJugadorEnLaLlave(error)) throw new ErrorJugadorEnLaLlave()
  if (error) throw new Error(error.message)
}

/**
 * SELECT único de los inscritos del panel del organizador (carga inicial del
 * servidor y recargas del cliente). Incluye `player_name`: sin él un invitado
 * (sin perfil) salía "—" hasta la primera recarga. Trae el tee, el género y el tee por defecto de la categoría:
 * con eso la fila del inscrito resuelve su tee y su HCP como el motor, sin una segunda lista.
 */
export const INSCRITOS_DEL_PANEL_SELECT =
  'id, user_id, player_name, handicap_at_registration, status, category_id, tee_id, genero, ' +
  'profiles(name, indice), categories(name, default_tee_color, gender)'

/** Inscritos del torneo para el panel del organizador, en orden de inscripción. Lanza si la consulta falla. */
export async function listInscritosDelPanel<T>(supabase: SupabaseClient, tournamentId: string): Promise<T[]> {
  const { data, error } = await supabase
    .from('players')
    .select(INSCRITOS_DEL_PANEL_SELECT)
    .eq('tournament_id', tournamentId)
    .order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as T[]
}

/**
 * ¿El torneo juega con tarjetas de grupo? (`juegaConTarjetasDeGrupo`, leído en la base). Lanza si la lectura falla:
 * quien llama decide (en `/api/game` es un 503 reintentable, nunca un «sí» o «no» inventado).
 */
/**
 * El scorer de la tarjeta de grupo de un jugador (`/ronda-libre/<codigo>/score`), con la misma resolución que el
 * «Anotar mi score» de la ficha (`destinoDelScorer` + `fetchCodigoSiSeAnota`). null si no tiene grupo con tarjeta o
 * la ronda ya no acepta scores: quien llama cae a la ficha. Lo usa el scorer legacy cuando el torneo arranca con
 * el jugador esperando en la pantalla: lo lleva directo a su tarjeta, no a buscarla (LB Open 02-dic).
 */
export async function fetchScorerDeTarjetaDeGrupo(
  supabase: SupabaseClient,
  tournamentId: string,
  playerId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id, tournament_group_players(player_id)')
    .eq('tournament_id', tournamentId)
  if (error) throw new Error(error.message)
  const destino = destinoDelScorer(playerId, (data ?? []) as GrupoParaScorer[])
  if (destino?.tipo !== 'ronda') return null
  const codigo = await fetchCodigoSiSeAnota(supabase, destino.rondaId)
  return codigo ? `/ronda-libre/${codigo}/score` : null
}

export async function fetchJuegaConTarjetasDeGrupo(supabase: SupabaseClient, tournamentId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id')
    .eq('tournament_id', tournamentId)
    .not('ronda_libre_id', 'is', null)
    .limit(1)
  if (error) throw new Error(error.message)
  return juegaConTarjetasDeGrupo((data ?? []) as Array<{ ronda_libre_id: string | null }>)
}
