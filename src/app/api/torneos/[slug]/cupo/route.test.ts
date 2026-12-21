import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const OWNER = 'owner-1'
const ADMIN = 'admin-1'
let authUser: { id: string } | null
let accessError: Error | null
let proUsers: Set<string>
const planReads: string[] = []
const updates: unknown[] = []

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: authUser } }) } }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { id: 't1', organizer_id: OWNER }, error: null }) }) }),
    }),
  }),
}))
vi.mock('@/lib/data/tournaments/access', async (orig) => {
  const f = await import('@/lib/data/tournaments/__fixtures__/tournament-access')
  return {
    ...(await orig<object>()),
    getTournamentAccess: async (svc: unknown, t: { id: string; organizer_id?: string | null }, userId: string) => {
      if (accessError) throw accessError
      return userId === ADMIN ? f.accessByTournament({ t1: { [ADMIN]: 'admin' } })(svc, t, userId) : f.ownerOnlyAccess(svc, t, userId)
    },
  }
})
vi.mock('@/golf/billing/require-feature', () => ({
  checkFeatureAccess: async (_svc: unknown, userId: string) => {
    planReads.push(userId)
    return { allowed: proUsers.has(userId) }
  },
  rechazoDeFeature: (access: { allowed: boolean }) => (access.allowed ? null : { status: 403, body: { error: 'pro_required' } }),
}))
vi.mock('@/lib/data/tournaments/cupo', () => ({
  updateMaxPlayers: async (_svc: unknown, id: string, max: number | null) => {
    updates.push({ id, max })
    return { ok: true, maxPlayers: max, approved: 3 }
  },
}))

import { PATCH } from './route'

const params = { params: Promise.resolve({ slug: 'copa' }) }
const patch = () =>
  PATCH(
    new NextRequest('https://golfersplus.vercel.app/api/torneos/copa/cupo', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ maxPlayers: 40 }),
    }),
    params,
  )

beforeEach(() => {
  authUser = null
  accessError = null
  proUsers = new Set([OWNER])
  planReads.length = 0
  updates.length = 0
})

describe('PATCH /api/torneos/[slug]/cupo', () => {
  it('the owner with Pro changes the quota', async () => {
    authUser = { id: OWNER }
    expect((await patch()).status).toBe(200)
    expect(updates).toEqual([{ id: 't1', max: 40 }])
  })

  it('an admin without Pro changes it with the owner plan', async () => {
    authUser = { id: ADMIN }
    expect((await patch()).status).toBe(200)
    expect(planReads).toEqual([OWNER])
  })

  it('the paywall answers with the owner plan, for the owner and for an admin', async () => {
    proUsers = new Set([ADMIN])
    authUser = { id: ADMIN }
    expect((await patch()).status).toBe(403)
    authUser = { id: OWNER }
    expect((await patch()).status).toBe(403)
    expect(updates).toHaveLength(0)
  })

  it('a stranger gets 403 without reading any plan', async () => {
    authUser = { id: 'ana' }
    expect((await patch()).status).toBe(403)
    expect(planReads).toHaveLength(0)
  })

  it('a failed access read is 503', async () => {
    authUser = { id: OWNER }
    accessError = new Error('down')
    expect((await patch()).status).toBe(503)
    expect(updates).toHaveLength(0)
  })
})
