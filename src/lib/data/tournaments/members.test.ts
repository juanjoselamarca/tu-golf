import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { addTournamentMember, fetchTournamentMembers, removeTournamentMember } from './members'

const T = 't1'
const OWNER = 'u-owner'
const ADMIN = 'u-admin'

type RpcResult = { data: null; error: { code?: string; message: string; hint?: string } | null }

function rpcClient(...results: RpcResult[]) {
  const rpc = vi.fn(async () => results.shift() ?? { data: null, error: null })
  return { client: { rpc } as unknown as SupabaseClient, rpc }
}

const rpcError = (code: string, hint: string): RpcResult => ({ data: null, error: { code, message: hint.toUpperCase(), hint } })

function readClient(opts: { rows?: { user_id: string; role: string }[]; membersError?: { message: string }; profiles?: { id: string; name: string | null }[] }) {
  const calls: { table: string; filters: unknown[] }[] = []
  const from = (table: string) => {
    const call = { table, filters: [] as unknown[] }
    calls.push(call)
    const chain: Record<string, unknown> = {}
    chain.select = () => chain
    chain.eq = (...a: unknown[]) => { call.filters.push(a); return chain }
    chain.order = async () => ({ data: opts.membersError ? null : opts.rows ?? [], error: opts.membersError ?? null })
    chain.in = async (_c: string, ids: string[]) => {
      call.filters.push(ids)
      return { data: (opts.profiles ?? []).filter((p) => ids.includes(p.id)), error: null }
    }
    return chain
  }
  return { client: { from } as unknown as SupabaseClient, calls }
}

describe('fetchTournamentMembers', () => {
  it('returns the owner and the members with their names', async () => {
    const { client, calls } = readClient({
      rows: [{ user_id: ADMIN, role: 'admin' }],
      profiles: [{ id: OWNER, name: 'Juanjo' }, { id: ADMIN, name: ' Max ' }],
    })
    const result = await fetchTournamentMembers(client, { id: T, organizer_id: OWNER })
    expect(result).toEqual({
      owner: { userId: OWNER, name: 'Juanjo' },
      members: [{ userId: ADMIN, role: 'admin', name: 'Max' }],
    })
    expect(calls[0]).toEqual({ table: 'tournament_members', filters: [['tournament_id', T]] })
  })

  it('leaves the name null when the profile has none', async () => {
    const { client } = readClient({ rows: [{ user_id: ADMIN, role: 'admin' }], profiles: [{ id: OWNER, name: null }] })
    const result = await fetchTournamentMembers(client, { id: T, organizer_id: OWNER })
    expect(result.owner.name).toBeNull()
    expect(result.members[0].name).toBeNull()
  })

  it('throws when the member read fails', async () => {
    const { client } = readClient({ membersError: { message: 'boom' } })
    await expect(fetchTournamentMembers(client, { id: T, organizer_id: OWNER })).rejects.toThrow('boom')
  })
})

describe('addTournamentMember', () => {
  it('calls the RPC with the role and the user client', async () => {
    const { client, rpc } = rpcClient({ data: null, error: null })
    expect(await addTournamentMember(client, { tournamentId: T, userId: ADMIN, role: 'admin' })).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('add_tournament_member', { p_tournament_id: T, p_user_id: ADMIN, p_role: 'admin' })
  })

  it.each([
    ['42501', 'sin_permiso'],
    ['42501', 'rol_superior'],
    ['42501', 'es_el_dueno'],
    ['22023', 'rol_invalido'],
    ['22023', 'usuario_no_existe'],
    ['23514', 'tope_admins'],
  ])('maps %s HINT %s to its reason without retrying', async (code, hint) => {
    const { client, rpc } = rpcClient(rpcError(code, hint))
    const result = await addTournamentMember(client, { tournamentId: T, userId: ADMIN, role: 'admin' })
    expect(result).toMatchObject({ ok: false, reason: hint })
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('retries once when the event link changed, and succeeds', async () => {
    const { client, rpc } = rpcClient(rpcError('40001', 'vinculo_cambio'), { data: null, error: null })
    expect(await addTournamentMember(client, { tournamentId: T, userId: ADMIN, role: 'admin' })).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('gives up after the single retry', async () => {
    const { client, rpc } = rpcClient(rpcError('40001', 'vinculo_cambio'), rpcError('40001', 'vinculo_cambio'))
    const result = await addTournamentMember(client, { tournamentId: T, userId: ADMIN, role: 'admin' })
    expect(result).toMatchObject({ ok: false, reason: 'vinculo_cambio' })
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('reports an unknown error as error, with its message', async () => {
    const { client } = rpcClient({ data: null, error: { code: '08006', message: 'connection lost' } })
    expect(await addTournamentMember(client, { tournamentId: T, userId: ADMIN, role: 'admin' })).toEqual({
      ok: false,
      reason: 'error',
      detail: 'connection lost',
    })
  })
})

describe('removeTournamentMember', () => {
  it('calls the RPC and maps its errors', async () => {
    const { client, rpc } = rpcClient(rpcError('42501', 'es_el_dueno'))
    const result = await removeTournamentMember(client, { tournamentId: T, userId: OWNER })
    expect(result).toMatchObject({ ok: false, reason: 'es_el_dueno' })
    expect(rpc).toHaveBeenCalledWith('remove_tournament_member', { p_tournament_id: T, p_user_id: OWNER })
  })

  it('retries once when the event link changed', async () => {
    const { client, rpc } = rpcClient(rpcError('40001', 'vinculo_cambio'), { data: null, error: null })
    expect(await removeTournamentMember(client, { tournamentId: T, userId: ADMIN })).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledTimes(2)
  })
})
