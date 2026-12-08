import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

const OWNER = '11111111-1111-4111-8111-111111111111'
const ADMIN = '22222222-2222-4222-8222-222222222222'
const INVITEE = '33333333-3333-4333-8333-333333333333'
const T = '44444444-4444-4444-8444-444444444444'

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  tournament: null as { id: string; organizer_id: string } | null,
  tournamentError: null as { message: string } | null,
  granted: [] as string[],
  accessError: null as Error | null,
  rateLimited: false,
  plan: { allowed: true } as { allowed: boolean; planNoVerificado?: boolean },
}))

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: () => {
      const b: Record<string, unknown> = {}
      for (const m of ['select', 'eq']) b[m] = () => b
      b.maybeSingle = async () => ({ data: state.tournament, error: state.tournamentError })
      return b
    },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: !state.rateLimited }), rateLimitHeaders: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/data/tournaments/access', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/access')>()),
  getTournamentAccess: async () => {
    if (state.accessError) throw state.accessError
    return { role: state.granted.length ? 'admin' : null, can: (p: string) => state.granted.includes(p) }
  },
}))
const checkFeatureAccess = vi.fn()
vi.mock('@/golf/billing/require-feature', async (orig) => ({
  ...(await orig<typeof import('@/golf/billing/require-feature')>()),
  checkFeatureAccess: (...a: unknown[]) => checkFeatureAccess(...a),
}))
const esParteDeUnEvento = vi.fn()
vi.mock('@/lib/data/torneos-dos-formatos', () => ({ esParteDeUnEvento: (...a: unknown[]) => esParteDeUnEvento(...a) }))
const fetchTournamentMembers = vi.fn()
const addTournamentMember = vi.fn()
const removeTournamentMember = vi.fn()
vi.mock('@/lib/data/tournaments/members', () => ({
  fetchTournamentMembers: (...a: unknown[]) => fetchTournamentMembers(...a),
  addTournamentMember: (...a: unknown[]) => addTournamentMember(...a),
  removeTournamentMember: (...a: unknown[]) => removeTournamentMember(...a),
}))

import { GET, POST } from './route'
import { DELETE } from './[userId]/route'
import { captureError } from '@/lib/error-tracking'
import { OWNER_PLAN_UNVERIFIED_MESSAGE, OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE } from '@/golf/billing/modo-por-plan'

const ALL = ['tournament.view', 'tournament.edit', 'members.manage']
const props = { params: Promise.resolve({ slug: 'ryder' }) }
const deleteProps = (userId: string) => ({ params: Promise.resolve({ slug: 'ryder', userId }) })
const req = (body?: unknown) => ({ json: async () => body } as unknown as NextRequest)
const LIST = { owner: { userId: OWNER, name: 'Juanjo' }, members: [{ userId: ADMIN, role: 'admin', name: 'Max' }] }

beforeEach(() => {
  vi.clearAllMocks()
  state.user = { id: ADMIN }
  state.tournament = { id: T, organizer_id: OWNER }
  state.tournamentError = null
  state.granted = ALL
  state.accessError = null
  state.rateLimited = false
  checkFeatureAccess.mockImplementation(async () => ({ tier: 'pro', requiredTier: 'pro', ...state.plan }))
  state.plan = { allowed: true }
  esParteDeUnEvento.mockResolvedValue(false)
  fetchTournamentMembers.mockResolvedValue(LIST)
  addTournamentMember.mockResolvedValue({ ok: true })
  removeTournamentMember.mockResolvedValue({ ok: true })
})

describe('GET /api/torneos/[slug]/members', () => {
  it('returns the owner, the members, the event flag and whether the viewer manages them', async () => {
    esParteDeUnEvento.mockResolvedValue(true)
    const res = await GET(req(), props)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ...LIST, inEvent: true, canManage: true, canInvite: true, viewerId: ADMIN })
  })

  it('reports canManage and canInvite false without members.manage, without reading the owner\'s plan', async () => {
    state.granted = ['tournament.view']
    const body = await (await GET(req(), props)).json()
    expect(body).toMatchObject({ canManage: false, canInvite: false })
    expect(checkFeatureAccess).not.toHaveBeenCalled()
  })

  it('reports canInvite false when the owner\'s plan is free, reading the owner\'s plan and not the viewer\'s', async () => {
    state.plan = { allowed: false }
    const res = await GET(req(), props)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ canManage: true, canInvite: false })
    expect(checkFeatureAccess).toHaveBeenCalledWith(expect.anything(), OWNER, 'tournament-collab')
  })

  it('keeps canInvite true when the owner\'s plan cannot be read: the invite answers why', async () => {
    state.plan = { allowed: false, planNoVerificado: true }
    const res = await GET(req(), props)
    expect(res.status).toBe(200)
    expect((await res.json()).canInvite).toBe(true)
  })

  it('keeps the panel and canInvite true when the plan check throws, and reports it', async () => {
    checkFeatureAccess.mockRejectedValue(new Error('billing down'))
    const res = await GET(req(), props)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ members: LIST.members, canInvite: true })
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('treats an unknown event state as a single tournament', async () => {
    esParteDeUnEvento.mockResolvedValue(null)
    expect((await (await GET(req(), props)).json()).inEvent).toBe(false)
  })

  it('answers 401 without session, 404 for an unknown slug, 403 without tournament.view', async () => {
    state.user = null
    expect((await GET(req(), props)).status).toBe(401)
    state.user = { id: ADMIN }
    state.tournament = null
    expect((await GET(req(), props)).status).toBe(404)
    state.tournament = { id: T, organizer_id: OWNER }
    state.granted = []
    const res = await GET(req(), props)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'sin_permiso' })
  })

  it('answers 503 when the access read fails and 500 when the list read fails, both reported', async () => {
    state.accessError = new Error('down')
    expect((await GET(req(), props)).status).toBe(503)
    state.accessError = null
    fetchTournamentMembers.mockRejectedValue(new Error('boom'))
    expect((await GET(req(), props)).status).toBe(500)
    expect(captureError).toHaveBeenCalledTimes(2)
  })
})

describe('POST /api/torneos/[slug]/members', () => {
  it('invites as admin and returns the fresh panel', async () => {
    fetchTournamentMembers.mockResolvedValue({ ...LIST, members: [...LIST.members, { userId: INVITEE, role: 'admin', name: 'Ale' }] })
    const res = await POST(req({ userId: INVITEE }), props)
    expect(res.status).toBe(200)
    expect(addTournamentMember).toHaveBeenCalledWith(expect.anything(), { tournamentId: T, userId: INVITEE, role: 'admin' })
    expect((await res.json()).members).toHaveLength(2)
  })

  it('checks the owner\'s plan, not the inviter\'s, and answers 403 pro_required without writing when it is free', async () => {
    state.plan = { allowed: false }
    const res = await POST(req({ userId: INVITEE }), props)
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ error: 'pro_required', message: OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE })
    expect(checkFeatureAccess).toHaveBeenCalledWith(expect.anything(), OWNER, 'tournament-collab')
    expect(addTournamentMember).not.toHaveBeenCalled()
  })

  it('answers 503 plan_unavailable without writing when the plan cannot be read', async () => {
    state.plan = { allowed: false, planNoVerificado: true }
    const res = await POST(req({ userId: INVITEE }), props)
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: 'plan_unavailable', message: OWNER_PLAN_UNVERIFIED_MESSAGE })
    expect(addTournamentMember).not.toHaveBeenCalled()
  })

  it('without members.manage answers 403 sin_permiso before reading the owner\'s plan', async () => {
    state.granted = ['tournament.view']
    state.plan = { allowed: false }
    const res = await POST(req({ userId: INVITEE }), props)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'sin_permiso' })
    expect(checkFeatureAccess).not.toHaveBeenCalled()
    expect(addTournamentMember).not.toHaveBeenCalled()
  })

  it('answers 503 without writing when the permission cannot be read', async () => {
    state.accessError = new Error('down')
    expect((await POST(req({ userId: INVITEE }), props)).status).toBe(503)
    expect(addTournamentMember).not.toHaveBeenCalled()
  })

  it('rejects a body without a valid user id', async () => {
    expect((await POST(req({ userId: 'x' }), props)).status).toBe(400)
    expect((await POST(req(undefined), props)).status).toBe(400)
    expect(addTournamentMember).not.toHaveBeenCalled()
  })

  it('answers 429 when rate limited, before touching the database', async () => {
    state.rateLimited = true
    expect((await POST(req({ userId: INVITEE }), props)).status).toBe(429)
    expect(addTournamentMember).not.toHaveBeenCalled()
  })

  it.each([
    ['sin_permiso', 403, false],
    ['rol_superior', 403, false],
    ['es_el_dueno', 409, false],
    ['usuario_no_existe', 404, false],
    ['tope_admins', 409, false],
    ['vinculo_cambio', 409, false],
    ['rol_invalido', 500, true],
    ['error', 500, true],
  ])('maps %s to %i (reported: %s)', async (reason, status, reported) => {
    addTournamentMember.mockResolvedValue({ ok: false, reason, detail: 'detail' })
    const res = await POST(req({ userId: INVITEE }), props)
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual({ error: reason })
    expect(vi.mocked(captureError).mock.calls.length > 0).toBe(reported)
  })
})

describe('DELETE /api/torneos/[slug]/members/[userId]', () => {
  it('removes the member and returns the fresh panel', async () => {
    const res = await DELETE(req(), deleteProps(INVITEE))
    expect(res.status).toBe(200)
    expect(removeTournamentMember).toHaveBeenCalledWith(expect.anything(), { tournamentId: T, userId: INVITEE })
    expect((await res.json()).viewerId).toBe(ADMIN)
  })

  it('answers 200 saved when whoever removed themselves can no longer read the list', async () => {
    removeTournamentMember.mockImplementation(async () => { state.granted = []; return { ok: true } })
    const res = await DELETE(req(), deleteProps(ADMIN))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ saved: true })
  })

  it('answers 200 saved when the write landed but the re-read failed', async () => {
    fetchTournamentMembers.mockRejectedValue(new Error('down'))
    const res = await POST(req({ userId: INVITEE }), props)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ saved: true })
    state.accessError = new Error('down')
    expect(await (await DELETE(req(), deleteProps(INVITEE))).json()).toEqual({ saved: true })
  })

  it('removes even when the owner\'s plan is free, and the fresh panel says inviting is closed', async () => {
    state.plan = { allowed: false }
    const res = await DELETE(req(), deleteProps(INVITEE))
    expect(res.status).toBe(200)
    expect(removeTournamentMember).toHaveBeenCalledWith(expect.anything(), { tournamentId: T, userId: INVITEE })
    expect((await res.json()).canInvite).toBe(false)
  })

  it('maps the owner as target to 409 and rejects a malformed id', async () => {
    removeTournamentMember.mockResolvedValue({ ok: false, reason: 'es_el_dueno' })
    expect((await DELETE(req(), deleteProps(OWNER))).status).toBe(409)
    expect((await DELETE(req(), deleteProps('nope'))).status).toBe(400)
    expect(removeTournamentMember).toHaveBeenCalledTimes(1)
  })

  it('answers 401 without session', async () => {
    state.user = null
    expect((await DELETE(req(), deleteProps(INVITEE))).status).toBe(401)
    expect(removeTournamentMember).not.toHaveBeenCalled()
  })
})
