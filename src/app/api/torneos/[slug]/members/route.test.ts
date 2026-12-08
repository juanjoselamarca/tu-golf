import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The routes gate with getTournamentAccess (service client) and then call the RPCs with the USER's client. The RPC
// doubles below answer like the migration 20261207210000 (SQLSTATE + HINT), so the mapping is exercised for real.
const OWNER = '11111111-1111-4111-8111-111111111111'
const ADMIN = '22222222-2222-4222-8222-222222222222'
const STRANGER = '33333333-3333-4333-8333-333333333333'
const MAX = '44444444-4444-4444-8444-444444444444'

let authUser: { id: string } | null
let members: { user_id: string; role: string }[]
let rpcCalls: { fn: string; args: Record<string, unknown>; as: string }[]
let proUsers: Set<string>

function rpcLikeTheDatabase(fn: string, args: Record<string, string>) {
  const me = authUser!.id
  const manages = me === OWNER || members.some((m) => m.user_id === me)
  if (!manages) return { error: { code: '42501', hint: 'sin_permiso', message: 'FORBIDDEN' } }
  if (args.p_user_id === OWNER) return { error: { code: '42501', hint: 'es_el_dueno', message: 'FORBIDDEN' } }
  if (fn === 'add_tournament_member') {
    if (!members.some((m) => m.user_id === args.p_user_id)) members.push({ user_id: args.p_user_id, role: args.p_role })
  } else {
    members = members.filter((m) => m.user_id !== args.p_user_id)
  }
  return { error: null }
}

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: authUser } }) },
    rpc: async (fn: string, args: Record<string, string>) => {
      rpcCalls.push({ fn, args, as: authUser!.id })
      return rpcLikeTheDatabase(fn, args)
    },
    from: (table: string) => {
      if (table !== 'tournament_members') throw new Error(`unexpected table ${table}`)
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        then: (ok: (v: unknown) => unknown) => ok({ data: members, error: null }),
      }
      return chain
    },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'tournaments') {
        const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { id: 't1', organizer_id: OWNER }, error: null }) }
        return chain
      }
      if (table === 'profiles') {
        return { select: () => ({ in: async (_c: string, ids: string[]) => ({ data: ids.map((id) => ({ id, name: `N ${id.slice(0, 1)}`, email: null })), error: null }) }) }
      }
      throw new Error(`unexpected table ${table}`)
    },
  }),
}))
vi.mock('@/lib/data/tournaments/access', async (orig) => ({
  ...(await orig<object>()),
  getTournamentAccess: async (_svc: unknown, _t: unknown, userId: string) => {
    const role = userId === OWNER ? 'owner' : members.find((m) => m.user_id === userId)?.role
    return role ? { role, can: () => true } : { role: null, can: () => false }
  },
}))
vi.mock('@/golf/billing/require-feature', () => ({
  checkFeatureAccess: async (_svc: unknown, userId: string) => ({ allowed: proUsers.has(userId) }),
  rechazoDeFeature: (access: { allowed: boolean }) => (access.allowed ? null : { status: 403, body: { error: 'pro_required' } }),
}))

import { GET, POST } from './route'
import { DELETE } from './[userId]/route'

const URL_BASE = 'https://golfersplus.vercel.app/api/torneos/copa/members'
const get = () => GET(new NextRequest(URL_BASE), { params: Promise.resolve({ slug: 'copa' }) })
const post = (userId: string) =>
  POST(
    new NextRequest(URL_BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId }) }),
    { params: Promise.resolve({ slug: 'copa' }) },
  )
const del = (userId: string) =>
  DELETE(new NextRequest(`${URL_BASE}/${userId}`, { method: 'DELETE' }), { params: Promise.resolve({ slug: 'copa', userId }) })

beforeEach(() => {
  authUser = null
  members = [{ user_id: ADMIN, role: 'admin' }]
  rpcCalls = []
  proUsers = new Set([OWNER])
})

describe('/api/torneos/[slug]/members', () => {
  it('without a session answers 401', async () => {
    expect((await get()).status).toBe(401)
    expect((await post(MAX)).status).toBe(401)
    expect((await del(ADMIN)).status).toBe(401)
  })

  it('a non-member gets 403 on every verb and never reaches the RPC', async () => {
    authUser = { id: STRANGER }
    expect((await get()).status).toBe(403)
    expect((await post(MAX)).status).toBe(403)
    expect((await del(ADMIN)).status).toBe(403)
    expect(rpcCalls).toEqual([])
  })

  it('lists the owner first and tells whether the caller manages', async () => {
    authUser = { id: ADMIN }
    const res = await get()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.canManage).toBe(true)
    expect(body.members.map((m: { userId: string; role: string }) => [m.userId, m.role])).toEqual([[OWNER, 'owner'], [ADMIN, 'admin']])
  })

  it('an admin adds and removes a co-organizer through the RPCs, as themself', async () => {
    authUser = { id: ADMIN }
    expect((await post(MAX)).status).toBe(200)
    expect(members.map((m) => m.user_id)).toEqual([ADMIN, MAX])
    expect((await del(MAX)).status).toBe(200)
    expect(members.map((m) => m.user_id)).toEqual([ADMIN])
    expect(rpcCalls).toEqual([
      { fn: 'add_tournament_member', args: { p_tournament_id: 't1', p_user_id: MAX, p_role: 'admin' }, as: ADMIN },
      { fn: 'remove_tournament_member', args: { p_tournament_id: 't1', p_user_id: MAX }, as: ADMIN },
    ])
  })

  it('the owner cannot be removed: 409 before the RPC, and the RPC refusal maps the same', async () => {
    authUser = { id: ADMIN }
    const res = await del(OWNER)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('owner')
    expect(rpcCalls).toEqual([])
    const add = await post(OWNER)
    expect(add.status).toBe(409)
    expect((await add.json()).message).toBe('El dueño del torneo no se puede quitar ni cambiar.')
  })

  it('adding counts the owner plan, not the admin one', async () => {
    authUser = { id: ADMIN }
    proUsers = new Set()
    expect((await post(MAX)).status).toBe(403)
    expect(rpcCalls).toEqual([])
  })

  it('rejects a body or a url without a valid user id', async () => {
    authUser = { id: OWNER }
    expect((await post('max')).status).toBe(400)
    expect((await del('max')).status).toBe(400)
    expect(rpcCalls).toEqual([])
  })
})
