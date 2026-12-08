/**
 * Tournament members (admins besides the owner). The owner is `tournaments.organizer_id` and has no member row.
 * Writes go through `add_tournament_member` / `remove_tournament_member` with the USER's client: the database checks
 * `members.manage`, the admin cap and, in a two-format event, applies the change to both tournaments.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { leerNombresDePerfilCon } from '@/lib/data/nombres-de-perfil-lectura'

export interface TournamentPerson {
  userId: string
  name: string | null
}

export interface TournamentMember extends TournamentPerson {
  role: string
}

export interface TournamentMembers {
  owner: TournamentPerson
  members: TournamentMember[]
}

/** GET body of `/api/torneos/[slug]/members`. */
export interface TournamentMembersPanel extends TournamentMembers {
  /** The tournament is part of a two-format event: inviting or removing applies to both tournaments. */
  inEvent: boolean
  /** The viewer holds `members.manage`. */
  canManage: boolean
  /** The viewer holds `members.manage` and the owner's plan allows inviting. Also true when the plan could not be
   * read: the invite answers why. */
  canInvite: boolean
  viewerId: string
}

/** The HINTs the member RPCs raise with. */
export const MEMBER_RPC_ERRORS = [
  'sin_permiso',
  'rol_superior',
  'es_el_dueno',
  'rol_invalido',
  'usuario_no_existe',
  'tope_admins',
  'vinculo_cambio',
] as const

export type MemberWriteError = (typeof MEMBER_RPC_ERRORS)[number] | 'error'

export type MemberWriteResult = { ok: true } | { ok: false; reason: MemberWriteError; detail?: string }

type RpcError = { message: string; hint?: string | null }

export async function fetchTournamentMembers(
  supabase: SupabaseClient,
  tournament: { id: string; organizer_id: string },
): Promise<TournamentMembers> {
  const { data, error } = await supabase
    .from('tournament_members')
    .select('user_id, role')
    .eq('tournament_id', tournament.id)
    .order('created_at')
  if (error) throw new Error(`tournament members read failed: ${error.message}`)
  const rows = (data ?? []) as { user_id: string; role: string }[]
  const names = await leerNombresDePerfilCon(supabase, [tournament.organizer_id, ...rows.map((row) => row.user_id)])
  return {
    owner: { userId: tournament.organizer_id, name: names.get(tournament.organizer_id) ?? null },
    members: rows.map((row) => ({ userId: row.user_id, role: row.role, name: names.get(row.user_id) ?? null })),
  }
}

function memberWriteErrorOf(error: RpcError): MemberWriteError {
  const hint = error.hint ?? ''
  return (MEMBER_RPC_ERRORS as readonly string[]).includes(hint) ? (hint as MemberWriteError) : 'error'
}

/** `vinculo_cambio`: another transaction linked the tournament to a sibling while the RPC took its locks; nothing changed. */
async function withOneRetryOnLinkChange(call: () => PromiseLike<{ error: RpcError | null }>): Promise<MemberWriteResult> {
  let { error } = await call()
  if (error && memberWriteErrorOf(error) === 'vinculo_cambio') ({ error } = await call())
  if (!error) return { ok: true }
  return { ok: false, reason: memberWriteErrorOf(error), detail: error.message }
}

export function addTournamentMember(
  supabase: SupabaseClient,
  args: { tournamentId: string; userId: string; role: string },
): Promise<MemberWriteResult> {
  return withOneRetryOnLinkChange(() =>
    supabase.rpc('add_tournament_member', { p_tournament_id: args.tournamentId, p_user_id: args.userId, p_role: args.role }),
  )
}

/** Idempotent: removing someone who is not a member succeeds without changes. */
export function removeTournamentMember(
  supabase: SupabaseClient,
  args: { tournamentId: string; userId: string },
): Promise<MemberWriteResult> {
  return withOneRetryOnLinkChange(() =>
    supabase.rpc('remove_tournament_member', { p_tournament_id: args.tournamentId, p_user_id: args.userId }),
  )
}
