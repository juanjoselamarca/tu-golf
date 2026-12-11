/**
 * src/lib/push/tournament-watchers.ts — access to `tournament_watchers` (service role). A follow is (identity, target):
 * the tournament itself, one of its players or one of its teams (`tournament_groups`). Same identities as
 * `round_watchers` (watchers.ts). Migration 20261211120000_tournament_watchers.sql.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { esTablaAusente } from '@/lib/data/pg-errors'
import { captureError } from '@/lib/error-tracking'
import { idBatches, type WatcherRemoval } from './watchers'

/** Follows per tournament, the three targets together: bounds the fan-out of each push. */
export const MAX_WATCHERS_PER_TOURNAMENT = 500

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
): Promise<void> {
  for (const [column, ids] of [['push_subscription_id', removal.subscriptionIds], ['user_id', removal.userIds]] as const) {
    for (const batch of idBatches(ids)) {
      const { error } = await admin.from('tournament_watchers').delete().eq('tournament_id', tournamentId).eq('target', target).in(column, batch)
      if (error) throw new Error(`tournament_watchers delete (${column}): ${error.message}`)
    }
  }
}
