/**
 * src/lib/push/tournament-watchers.ts — access to `tournament_watchers` (service role). A follow is (identity, target):
 * the tournament itself, one of its players or one of its teams (`tournament_groups`). Same identities as
 * `round_watchers` (watchers.ts). Migration 20261211120000_tournament_watchers.sql.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { formatoRealDelTorneo, seJuegaComoCopa } from '@/golf/formats'
import { followScopes, isFollowableTeamCard, type FollowScope, type TournamentFollowRef } from '@/golf/notifications/tournament-follow'
import { juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'
import { torneoEnVivo } from '@/golf/tournament-live-status'
import { JUGADOR_FUERA_STATUSES, torneoVisiblePublicamente } from '@/golf/tournament-status'
import { esTablaAusente } from '@/lib/data/pg-errors'
import { fetchEquiposDeRondas } from '@/lib/data/ronda-libre'
import { captureError } from '@/lib/error-tracking'
import { identityColumn, idBatches, WatcherLimitError, type WatcherIdentity, type WatcherRemoval } from './watchers'

/** Follows per tournament, the three targets together: bounds the fan-out of each push. */
export const MAX_WATCHERS_PER_TOURNAMENT = 500
/** One follower's follows in one tournament (the tournament, a few players, a team): no one fills the cap alone. */
export const MAX_FOLLOWS_PER_IDENTITY = 10

export class FollowLimitError extends Error {
  constructor(tournamentId: string) { super(`One follower reached its follows in tournament ${tournamentId}`) }
}

export interface TournamentWatcherRow {
  user_id: string | null
  push_subscription_id: string | null
  player_id: string | null
  group_id: string | null
}

/** The generated `target` column: the player, the team or the tournament. */
export function watcherTarget(w: Pick<TournamentWatcherRow, 'player_id' | 'group_id'>, tournamentId: string): string {
  return w.player_id ?? w.group_id ?? tournamentId
}

/** Followers of a tournament. Without the table (code deployed before the migration) nobody follows: a warning, never a failure. */
export async function fetchTournamentWatchers(admin: SupabaseClient, tournamentId: string): Promise<TournamentWatcherRow[]> {
  const { data, error } = await admin
    .from('tournament_watchers')
    .select('user_id, push_subscription_id, player_id, group_id')
    .eq('tournament_id', tournamentId)
    .order('created_at')
    .limit(MAX_WATCHERS_PER_TOURNAMENT)
  if (error) {
    if (esTablaAusente(error)) {
      void captureError(new Error(`tournament_watchers missing: ${error.code ?? ''}`.trim()), {
        context: 'push.tournament-watchers', level: 'warning', meta: { tournamentId },
      })
      return []
    }
    throw new Error(`tournament_watchers read: ${error.message}`)
  }
  return (data ?? []) as TournamentWatcherRow[]
}

/** Removes the follows of one target for the given identities (same rule as `removeWatchersByIdentity`). */
export async function removeTournamentWatchers(
  admin: SupabaseClient,
  tournamentId: string,
  target: string,
  removal: WatcherRemoval,
  createdBefore?: string,
): Promise<void> {
  for (const [column, ids] of [['push_subscription_id', removal.subscriptionIds], ['user_id', removal.userIds]] as const) {
    for (const batch of idBatches(ids)) {
      const rows = admin.from('tournament_watchers').delete().eq('tournament_id', tournamentId).eq('target', target).in(column, batch)
      const { error } = await (createdBefore ? rows.lt('created_at', createdBefore) : rows)
      if (error) throw new Error(`tournament_watchers delete (${column}): ${error.message}`)
    }
  }
}

/** A follow ready to write: the tournament and, at most, one of its players or teams. */
export interface TournamentFollow {
  tournamentId: string
  playerId: string | null
  groupId: string | null
}

/** Why a follow is refused: unknown or not public, not live, or a target the tournament's board does not tell. */
export type FollowRejection = 'not_found' | 'not_live' | 'not_followable'

interface FollowedTournamentRow {
  id: string
  status: string | null
  date_start: string | null
  date_end: string | null
  format: string | null
  formato_juego: string | null
  tournament_groups: Array<{ id: string; ronda_libre_id: string | null }> | null
}

async function fetchFollowedTournament(admin: SupabaseClient, slug: string): Promise<FollowedTournamentRow | null> {
  const { data, error } = await admin
    .from('tournaments')
    .select('id, status, date_start, date_end, format, formato_juego, tournament_groups(id, ronda_libre_id)')
    .eq('slug', slug)
    .maybeSingle()
  if (error) throw new Error(`tournament read: ${error.message}`)
  return (data as FollowedTournamentRow | null) ?? null
}

async function inSomeGroup(admin: SupabaseClient, playerId: string, groupIds: string[]): Promise<boolean> {
  if (groupIds.length === 0) return false
  const { data, error } = await admin.from('tournament_group_players').select('id').eq('player_id', playerId).in('group_id', groupIds).limit(1)
  if (error) throw new Error(`tournament_group_players read: ${error.message}`)
  return (data ?? []).length > 0
}

/**
 * Checks a follow before writing it: a public tournament being played, a player or team of THAT tournament, and a
 * target its board tells (`followScopes`; a team, only when its card is one team, like the fan-out).
 */
export async function resolveTournamentFollow(
  admin: SupabaseClient,
  ref: TournamentFollowRef,
  now: Date = new Date(),
): Promise<TournamentFollow | FollowRejection> {
  const t = await fetchFollowedTournament(admin, ref.slug)
  if (!t || !torneoVisiblePublicamente(t.status)) return 'not_found'
  if (!torneoEnVivo(t.status, t.date_start, t.date_end, now)) return 'not_live'

  const groups = t.tournament_groups ?? []
  const format = formatoRealDelTorneo(t)
  // Match play publishes its full net (LB-5): every viewer sees the cup.
  const cup = seJuegaComoCopa({ formato: format, caminoRondaLibre: juegaConTarjetasDeGrupo(groups), netoVisible: true })
  const scope: FollowScope = ref.playerId ? 'player' : ref.groupId ? 'team' : 'tournament'
  if (!followScopes(format, cup).includes(scope)) return 'not_followable'

  if (ref.playerId) {
    const { data, error } = await admin.from('players').select('id, status').eq('id', ref.playerId).eq('tournament_id', t.id).maybeSingle()
    if (error) throw new Error(`players read: ${error.message}`)
    if (!data) return 'not_found'
    if ((JUGADOR_FUERA_STATUSES as readonly string[]).includes(data.status)) return 'not_followable'
    // Only a player in a group plays a card: one without a group would never move nor be told.
    if (!(await inSomeGroup(admin, ref.playerId, groups.map((g) => g.id)))) return 'not_followable'
  }
  if (ref.groupId) {
    const group = groups.find((g) => g.id === ref.groupId)
    if (!group) return 'not_found'
    const teams = group.ronda_libre_id ? (await fetchEquiposDeRondas(admin, [group.ronda_libre_id])).get(group.ronda_libre_id) ?? [] : []
    if (!isFollowableTeamCard(teams.length)) return 'not_followable'
  }
  return { tournamentId: t.id, playerId: ref.playerId ?? null, groupId: ref.groupId ?? null }
}

/**
 * Follows with one identity (the CHECK allows one per row). Idempotent; a new follow counts against
 * MAX_WATCHERS_PER_TOURNAMENT (the three targets together) and MAX_FOLLOWS_PER_IDENTITY. Following again renews
 * `created_at`: a "Dejar de seguir" tapped before it (removeTournamentFollow's `createdBefore`) leaves it alone.
 */
export async function addTournamentWatcher(admin: SupabaseClient, follow: TournamentFollow, identity: WatcherIdentity): Promise<void> {
  const [column, value] = identityColumn(identity)
  const target = watcherTarget({ player_id: follow.playerId, group_id: follow.groupId }, follow.tournamentId)

  const { data: already, error: readError } = await admin
    .from('tournament_watchers').select('id').eq(column, value).eq('target', target).maybeSingle()
  if (readError) throw new Error(`tournament_watchers read: ${readError.message}`)
  if (!already) {
    const rows = () => admin.from('tournament_watchers').select('id', { count: 'exact', head: true }).eq('tournament_id', follow.tournamentId)
    const [mine, all] = await Promise.all([rows().eq(column, value), rows()])
    for (const { error } of [mine, all]) if (error) throw new Error(`tournament_watchers count: ${error.message}`)
    if ((mine.count ?? 0) >= MAX_FOLLOWS_PER_IDENTITY) throw new FollowLimitError(follow.tournamentId)
    if ((all.count ?? 0) >= MAX_WATCHERS_PER_TOURNAMENT) throw new WatcherLimitError(follow.tournamentId)
  }

  const { error } = await admin.from('tournament_watchers').upsert(
    {
      [column]: value, tournament_id: follow.tournamentId, player_id: follow.playerId, group_id: follow.groupId,
      created_at: new Date().toISOString(),
    },
    { onConflict: `${column},target` },
  )
  if (error) throw new Error(`tournament_watchers upsert: ${error.message}`)
}

/**
 * Stops a follow for the given identities. Any tournament state: one that closed or does not exist has nothing left to
 * stop. With `createdBefore`, only a follow made before then (the tap of a "Dejar de seguir" that arrives late).
 */
export async function removeTournamentFollow(
  admin: SupabaseClient, ref: TournamentFollowRef, removal: WatcherRemoval, createdBefore?: string,
): Promise<void> {
  const t = await fetchFollowedTournament(admin, ref.slug)
  if (!t) return
  const target = watcherTarget({ player_id: ref.playerId ?? null, group_id: ref.groupId ?? null }, t.id)
  await removeTournamentWatchers(admin, t.id, target, removal, createdBefore)
}
