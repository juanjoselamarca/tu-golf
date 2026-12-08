/**
 * What a user may do in a tournament. The owner is `tournaments.organizer_id` (implicit role `owner`, no member row);
 * anyone else gets the role of their `tournament_members` row. Both are resolved by the database function
 * `tournament_access_of`, the only role → permissions map: there is no copy in TS. A failed read throws
 * `TournamentAccessReadError` (the route answers 503), never "no access".
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { TournamentPermission } from '@/golf/torneo/permissions'

export interface TournamentAccess {
  role: string | null
  can(permission: TournamentPermission): boolean
}

export class TournamentAccessReadError extends Error {
  constructor(context: string, cause: unknown) {
    super(`tournament access read failed: ${context}`, { cause })
    this.name = 'TournamentAccessReadError'
  }
}

export const ACCESS_UNAVAILABLE_MESSAGE = 'No se pudo verificar tu acceso al torneo. Intenta de nuevo.'

const NO_ACCESS: TournamentAccess = { role: null, can: () => false }

export async function getTournamentAccess(
  svc: SupabaseClient,
  tournament: { id: string },
  userId: string | null | undefined,
): Promise<TournamentAccess> {
  if (!userId) return NO_ACCESS
  const { data, error } = await svc.rpc('tournament_access_of', { p_tournament_id: tournament.id, p_user_id: userId })
  if (error) throw new TournamentAccessReadError('tournament_access_of', error)
  const row = ((data ?? []) as { role: string; permissions: string[] | null }[])[0]
  if (!row) return NO_ACCESS
  const granted = new Set(row.permissions ?? [])
  return { role: row.role, can: (permission) => granted.has(permission) }
}

/** Tournaments where the user is a member (not owner). */
export async function fetchMemberTournamentIds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data, error } = await supabase.from('tournament_members').select('tournament_id').eq('user_id', userId)
  if (error) throw new TournamentAccessReadError('member tournaments', error)
  return ((data ?? []) as { tournament_id: string }[]).map((row) => row.tournament_id)
}
