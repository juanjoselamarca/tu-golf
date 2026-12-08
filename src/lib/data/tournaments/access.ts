/**
 * What a user may do in a tournament. The owner is `tournaments.organizer_id` (implicit role `owner`, no member row);
 * anyone else gets the role of their `tournament_members` row. Both are resolved by the database function
 * `tournament_access_of`, the only role → permissions map: there is no copy in TS. A failed read throws
 * `TournamentAccessReadError` (the route answers 503), never "no access".
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { TournamentPermission } from '@/golf/torneo/permissions'
import { captureError } from '@/lib/error-tracking'
import { esTablaAusente } from '@/lib/data/pg-errors'
import { esFuncionInexistente } from '@/lib/data/funcion-inexistente'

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
const OWNER_ACCESS: TournamentAccess = { role: 'owner', can: () => true }

export async function getTournamentAccess(
  svc: SupabaseClient,
  tournament: { id: string },
  userId: string | null | undefined,
): Promise<TournamentAccess> {
  if (!userId) return NO_ACCESS
  const { data, error } = await svc.rpc('tournament_access_of', { p_tournament_id: tournament.id, p_user_id: userId })
  if (esFuncionInexistente(error)) return ownerOnlyAccessBeforeMembers(svc, tournament.id, userId)
  if (error) throw new TournamentAccessReadError('tournament_access_of', error)
  const row = ((data ?? []) as { role: string; permissions: string[] | null }[])[0]
  if (!row) return NO_ACCESS
  const granted = new Set(row.permissions ?? [])
  return { role: row.role, can: (permission) => granted.has(permission) }
}

/** Until the members migration is applied the function does not exist: the owner has every permission, nobody else any. */
async function ownerOnlyAccessBeforeMembers(svc: SupabaseClient, tournamentId: string, userId: string) {
  const { data, error } = await svc.from('tournaments').select('organizer_id').eq('id', tournamentId).maybeSingle()
  if (error) throw new TournamentAccessReadError('tournaments.organizer_id', error)
  return (data as { organizer_id: string | null } | null)?.organizer_id === userId ? OWNER_ACCESS : NO_ACCESS
}

/** Tournaments where the user is a member (not owner). None while the table does not exist yet. */
export async function fetchMemberTournamentIds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data, error } = await supabase.from('tournament_members').select('tournament_id').eq('user_id', userId)
  if (esTablaAusente(error)) return []
  if (error) throw new TournamentAccessReadError('member tournaments', error)
  return ((data ?? []) as { tournament_id: string }[]).map((row) => row.tournament_id)
}

/** Tournaments where the user is a member holding every one of `permissions` (owned ones are not listed). */
export async function memberTournamentIdsWith(
  svc: SupabaseClient,
  userId: string,
  permissions: readonly TournamentPermission[],
): Promise<string[]> {
  const ids = await fetchMemberTournamentIds(svc, userId)
  const accesses = await Promise.all(ids.map((id) => getTournamentAccess(svc, { id }, userId)))
  return ids.filter((_, i) => permissions.every((permission) => accesses[i].can(permission)))
}

/**
 * PostgREST `or` filter for the user's organizer lists: rows they own (`organizer_id`) or whose `idColumns` point at a
 * tournament where they are a member. A failed member read lists owned rows only (reported): a list never fails for it.
 */
export async function ownedOrMemberFilter(
  supabase: SupabaseClient,
  userId: string,
  idColumns: readonly string[],
): Promise<string> {
  let memberIds: string[] = []
  try {
    memberIds = await fetchMemberTournamentIds(supabase, userId)
  } catch (err) {
    void captureError(err, { context: 'tournaments.member_ids', level: 'warning' })
  }
  const inMembers = memberIds.length ? idColumns.map((column) => `${column}.in.(${memberIds.join(',')})`) : []
  return [`organizer_id.eq.${userId}`, ...inMembers].join(',')
}
