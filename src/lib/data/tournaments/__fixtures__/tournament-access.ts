// Test doubles for tournament access. `fakeAccessDb` answers `tournament_access_of` and the member list like the
// database would; `ownerOnlyAccess` replaces getTournamentAccess in route tests that only exercise owner vs stranger.
import type { SupabaseClient } from '@supabase/supabase-js'
import { TOURNAMENT_PERMISSIONS } from '@/golf/torneo/permissions'
import type { TournamentAccess } from '../access'

export const ALL_PERMISSIONS = [...TOURNAMENT_PERMISSIONS]

export interface FakeAccessDb {
  /** tournament id → organizer_id */
  owners?: Record<string, string>
  members?: { tournament_id: string; user_id: string; role: string }[]
  roles?: Record<string, string[]>
  error?: { message: string } | null
  /** `tournament_access_of` not deployed yet (PGRST202): access falls back to `tournaments.organizer_id`. */
  rpcMissing?: boolean
}

export function fakeAccessDb(db: FakeAccessDb): SupabaseClient {
  const roles = db.roles ?? { owner: ALL_PERMISSIONS, admin: ALL_PERMISSIONS }
  const members = db.members ?? []
  const rpc = async (fn: string, args: { p_tournament_id: string; p_user_id: string }) => {
    if (fn !== 'tournament_access_of') throw new Error(`unexpected rpc ${fn}`)
    if (db.rpcMissing) return { data: null, error: { code: 'PGRST202', message: 'function not found' } }
    if (db.error) return { data: null, error: db.error }
    const role =
      db.owners?.[args.p_tournament_id] === args.p_user_id
        ? 'owner'
        : members.find((m) => m.tournament_id === args.p_tournament_id && m.user_id === args.p_user_id)?.role
    return { data: role ? [{ role, permissions: roles[role] ?? [] }] : [], error: null }
  }
  const from = (table: string) => {
    if (table === 'tournaments') {
      let id: string | undefined
      const chain = {
        select: () => chain,
        eq: (_column: string, value: string) => {
          id = value
          return chain
        },
        maybeSingle: async () =>
          db.error ? { data: null, error: db.error } : { data: id && id in (db.owners ?? {}) ? { organizer_id: db.owners![id] } : null, error: null },
      }
      return chain
    }
    if (table !== 'tournament_members') throw new Error(`unexpected table ${table}`)
    let userId: string | undefined
    const chain = {
      select: () => chain,
      eq: (_column: string, value: string) => {
        userId = value
        return chain
      },
      then: (resolve: (v: unknown) => unknown) =>
        resolve(db.error ? { data: null, error: db.error } : { data: members.filter((m) => m.user_id === userId), error: null }),
    }
    return chain
  }
  return { rpc, from } as unknown as SupabaseClient
}

export async function ownerOnlyAccess(
  _svc: unknown,
  tournament: { id: string; organizer_id?: string | null },
  userId: string | null | undefined,
): Promise<TournamentAccess> {
  return userId && tournament.organizer_id === userId
    ? { role: 'owner', can: () => true }
    : { role: null, can: () => false }
}

/** getTournamentAccess from `{ [tournamentId]: { [userId]: role } }`, every role with all permissions: being admin of
 * one tournament grants nothing in another. */
export function accessByTournament(members: Record<string, Record<string, string>>) {
  return async (_svc: unknown, tournament: { id: string }, userId: string | null | undefined): Promise<TournamentAccess> => {
    const role = userId ? members[tournament.id]?.[userId] : undefined
    return role ? { role, can: () => true } : { role: null, can: () => false }
  }
}

/**
 * vi.mock('@/lib/data/tournaments/access', async (orig) =>
 *   (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withOwnerOnlyAccess(await orig()))
 */
export function withOwnerOnlyAccess(actual: object) {
  return { ...actual, getTournamentAccess: ownerOnlyAccess }
}

export interface TestAccessState {
  /** `{ [tournamentId]: { [userId]: role } }` besides the owner (`organizer_id`). */
  admins: Record<string, Record<string, string>>
  /** When set, the access read throws it (the route answers 503). */
  error: Error | null
}

/**
 * const access = vi.hoisted(() => ({ admins: {}, error: null }))
 * vi.mock('@/lib/data/tournaments/access', async (orig) =>
 *   (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withTestAccess(await orig(), access))
 */
export function withTestAccess(actual: object, state: TestAccessState) {
  return {
    ...actual,
    getTournamentAccess: async (
      svc: unknown,
      tournament: { id: string; organizer_id?: string | null },
      userId: string | null | undefined,
    ): Promise<TournamentAccess> => {
      if (state.error) throw state.error
      const owner = await ownerOnlyAccess(svc, tournament, userId)
      return owner.role ? owner : accessByTournament(state.admins)(svc, tournament, userId)
    },
  }
}
