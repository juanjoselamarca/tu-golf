/**
 * Organizers of a created tournament: the owner (`tournaments.organizer_id`, implicit role `owner`) plus the rows of
 * `tournament_members`. Adding and removing go only through the RPCs `add_tournament_member` /
 * `remove_tournament_member`, called with the USER's client: they check `members.manage`, anti-escalation, the owner
 * and the cap, and apply to both tournaments of a two-format event. Nothing here decides permissions.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { esTablaAusente } from '@/lib/data/pg-errors'
import { esFuncionInexistente } from '@/lib/data/funcion-inexistente'
import { MAX_TOURNAMENT_ADMINS, TOURNAMENT_ADMIN_ROLE } from '@/golf/torneo/permissions'


export interface TournamentMember {
  userId: string
  name: string | null
  email: string | null
  role: string
}

export type MemberChangeFailure =
  | 'forbidden'
  | 'owner'
  | 'cap'
  | 'user_not_found'
  | 'conflict'
  | 'unavailable'
  | 'unknown'

export type MemberChangeResult = { ok: true } | { ok: false; reason: MemberChangeFailure; message: string }

export const MENSAJES_DE_MIEMBROS: Record<MemberChangeFailure, string> = {
  forbidden: 'No tienes permiso para cambiar los organizadores.',
  owner: 'El dueño del torneo no se puede quitar ni cambiar.',
  cap: `Máximo ${MAX_TOURNAMENT_ADMINS} organizadores, contando al dueño.`,
  user_not_found: 'Esa cuenta no existe.',
  conflict: 'El torneo cambió mientras guardabas. Intenta de nuevo.',
  unavailable: 'Todavía no se pueden agregar organizadores. Intenta más tarde.',
  unknown: 'No se pudo guardar. Intenta de nuevo.',
}

export class MembersReadError extends Error {
  constructor(context: string, cause: unknown) {
    super(`tournament members read failed: ${context}`, { cause })
    this.name = 'MembersReadError'
  }
}

/**
 * Owner first, then members by arrival. Member rows are read with the user's client (RLS: only who sees the
 * tournament sees its members); names come from `profiles` through the service client, which the caller already gated.
 */
export async function listTournamentMembers(
  userClient: SupabaseClient,
  svc: SupabaseClient,
  tournament: { id: string; organizer_id: string },
): Promise<TournamentMember[]> {
  const { data, error } = await userClient
    .from('tournament_members')
    .select('user_id, role, created_at')
    .eq('tournament_id', tournament.id)
    .order('created_at', { ascending: true })
    .order('user_id', { ascending: true })
  if (error && !esTablaAusente(error)) throw new MembersReadError('tournament_members', error)
  const rows = ((error ? [] : data) ?? []) as { user_id: string; role: string }[]

  const ids = [tournament.organizer_id, ...rows.map((r) => r.user_id).filter((id) => id !== tournament.organizer_id)]
  const { data: perfiles, error: errPerfiles } = await svc.from('profiles').select('id, name, email').in('id', ids)
  if (errPerfiles) throw new MembersReadError('profiles', errPerfiles)
  const porId = new Map(((perfiles ?? []) as { id: string; name: string | null; email: string | null }[]).map((p) => [p.id, p]))
  const miembro = (userId: string, role: string): TournamentMember => ({
    userId, role, name: porId.get(userId)?.name ?? null, email: porId.get(userId)?.email ?? null,
  })

  return [
    miembro(tournament.organizer_id, 'owner'),
    ...rows.filter((r) => r.user_id !== tournament.organizer_id).map((r) => miembro(r.user_id, r.role)),
  ]
}

interface RpcError { code?: string; hint?: string; message?: string }

/** Maps an RPC error (SQLSTATE + HINT of the migration 20261207210000) to the reason the API answers. */
export function motivoDelError(error: RpcError): MemberChangeFailure {
  if (esFuncionInexistente(error)) return 'unavailable'
  if (error.hint === 'es_el_dueno') return 'owner'
  if (error.code === '42501') return 'forbidden'
  if (error.code === '23514' || error.hint === 'tope_admins') return 'cap'
  if (error.hint === 'usuario_no_existe') return 'user_not_found'
  if (error.code === '40001') return 'conflict'
  return 'unknown'
}

/** One retry on 40001: the RPC asks for it when the event link changed between reading it and locking it. */
async function llamarConReintento(userClient: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<MemberChangeResult> {
  for (let intento = 0; intento < 2; intento++) {
    const { error } = await userClient.rpc(fn, args)
    if (!error) return { ok: true }
    const reason = motivoDelError(error as RpcError)
    if (reason === 'conflict' && intento === 0) continue
    return { ok: false, reason, message: MENSAJES_DE_MIEMBROS[reason] }
  }
  return { ok: false, reason: 'conflict', message: MENSAJES_DE_MIEMBROS.conflict }
}

export function addTournamentMember(userClient: SupabaseClient, tournamentId: string, userId: string): Promise<MemberChangeResult> {
  return llamarConReintento(userClient, 'add_tournament_member', {
    p_tournament_id: tournamentId, p_user_id: userId, p_role: TOURNAMENT_ADMIN_ROLE,
  })
}

export function removeTournamentMember(userClient: SupabaseClient, tournamentId: string, userId: string): Promise<MemberChangeResult> {
  return llamarConReintento(userClient, 'remove_tournament_member', { p_tournament_id: tournamentId, p_user_id: userId })
}

/** HTTP status of each failure. `unknown` is the only one the route reports to error tracking. */
export function httpStatusDelMotivo(reason: MemberChangeFailure): number {
  switch (reason) {
    case 'forbidden': return 403
    case 'owner':
    case 'cap':
    case 'conflict': return 409
    case 'user_not_found': return 404
    case 'unavailable': return 503
    default: return 500
  }
}

/** Id and owner of the tournament the members routes act on (service client; gates come after). Throws on a failed read. */
export async function fetchTournamentOwnerBySlug(
  svc: SupabaseClient,
  slug: string,
): Promise<{ id: string; organizer_id: string } | null> {
  const { data, error } = await svc.from('tournaments').select('id, organizer_id').eq('slug', slug).maybeSingle()
  if (error) throw new MembersReadError('tournaments', error)
  return (data as { id: string; organizer_id: string } | null) ?? null
}
