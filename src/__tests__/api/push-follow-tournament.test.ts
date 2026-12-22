/**
 * /api/push/follow-tournament — follow a tournament, a player or a team with and without an account. The session, the
 * admin client and src/lib/push are mocked: what is checked is the endpoint's contract (identity, proof of possession,
 * what can be followed, the cap, the rate limit). The rules themselves are tested in tournament-watchers.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const getUserMock = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: getUserMock } })),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn(() => ({})) }))
vi.mock('@/lib/push/subscriptions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/push/subscriptions')>()
  return { ...real, upsertPushSubscription: vi.fn(), findOwnedSubscription: vi.fn() }
})
vi.mock('@/lib/push/tournament-watchers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/push/tournament-watchers')>()),
  resolveTournamentFollow: vi.fn(),
  addTournamentWatcher: vi.fn(),
  removeTournamentFollow: vi.fn(),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
// The persistent limiter counts in the base; here it counts in memory, so the test sees its key, ceiling and window.
vi.mock('@/lib/rate-limit', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/rate-limit')>()
  return { ...real, checkRateLimitPersistente: vi.fn(async (key: string, max: number, windowMs: number) => real.checkRateLimit(key, max, windowMs)) }
})

import { POST, DELETE } from '@/app/api/push/follow-tournament/route'
import { upsertPushSubscription, findOwnedSubscription, SubscriptionOwnershipError } from '@/lib/push/subscriptions'
import { addTournamentWatcher, FollowLimitError, removeTournamentFollow, resolveTournamentFollow } from '@/lib/push/tournament-watchers'
import { WatcherLimitError } from '@/lib/push/watchers'
import { checkRateLimitPersistente } from '@/lib/rate-limit'

const SUB = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: { p256dh: 'BPUBLICKEYPUBLICKEYPUBLICKEY', auth: 'AUTHSECRET123' },
}
const PROOF = { endpoint: SUB.endpoint, keys: { auth: SUB.keys.auth } }
const PLAYER = '11111111-1111-4111-8111-111111111111'
const GROUP = '22222222-2222-4222-8222-222222222222'
const FOLLOW = { tournamentId: 't-1', playerId: null, groupId: null }

let ipCounter = 0
function req(method: 'POST' | 'DELETE', body: unknown, ip?: string): NextRequest {
  return new NextRequest('http://localhost/api/push/follow-tournament', {
    method,
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip ?? `10.1.0.${++ipCounter}` },
  })
}

// The rate limit lives in memory for the whole file: each test starts in a window of its own.
let clock = Date.now()

beforeEach(() => {
  vi.clearAllMocks()
  clock += 61_000
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  getUserMock.mockResolvedValue({ data: { user: null } })
  vi.mocked(resolveTournamentFollow).mockResolvedValue(FOLLOW)
  vi.mocked(upsertPushSubscription).mockResolvedValue({ id: 'sub-1', existed: true })
  vi.mocked(addTournamentWatcher).mockResolvedValue(undefined)
  vi.mocked(removeTournamentFollow).mockResolvedValue(undefined)
})

describe('POST /api/push/follow-tournament', () => {
  it('without a session: the subscription without user_id and a follow by device', async () => {
    const res = await POST(req('POST', { slug: 'lb-open', subscription: SUB }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ following: true, identity: 'device' })
    expect(resolveTournamentFollow).toHaveBeenCalledWith(expect.anything(), { slug: 'lb-open' })
    expect(upsertPushSubscription).toHaveBeenCalledWith(expect.anything(), { subscription: SUB, userId: undefined })
    expect(addTournamentWatcher).toHaveBeenCalledWith(expect.anything(), FOLLOW, { kind: 'device', subscriptionId: 'sub-1' })
  })

  it('with a session: the device refreshed with its user_id and a follow by user', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u-9' } } })
    const player = { tournamentId: 't-1', playerId: PLAYER, groupId: null }
    vi.mocked(resolveTournamentFollow).mockResolvedValue(player)
    const res = await POST(req('POST', { slug: 'lb-open', playerId: PLAYER, subscription: SUB }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ following: true, identity: 'user' })
    expect(resolveTournamentFollow).toHaveBeenCalledWith(expect.anything(), { slug: 'lb-open', playerId: PLAYER })
    expect(upsertPushSubscription).toHaveBeenCalledWith(expect.anything(), { subscription: SUB, userId: 'u-9' })
    expect(addTournamentWatcher).toHaveBeenCalledWith(expect.anything(), player, { kind: 'user', userId: 'u-9' })
  })

  it('a player or a group of another tournament: 404 and nothing written', async () => {
    vi.mocked(resolveTournamentFollow).mockResolvedValue('not_found')
    expect((await POST(req('POST', { slug: 'lb-open', playerId: PLAYER, subscription: SUB }))).status).toBe(404)
    expect((await POST(req('POST', { slug: 'lb-open', groupId: GROUP, subscription: SUB }))).status).toBe(404)
    expect(upsertPushSubscription).not.toHaveBeenCalled()
    expect(addTournamentWatcher).not.toHaveBeenCalled()
  })

  it('a tournament that is not being played (closed, not started): 409 tournament_not_live', async () => {
    vi.mocked(resolveTournamentFollow).mockResolvedValue('not_live')
    const res = await POST(req('POST', { slug: 'lb-open', subscription: SUB }))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'tournament_not_live' })
    expect(addTournamentWatcher).not.toHaveBeenCalled()
  })

  it('a target the board does not tell (a player in a scramble): 409 not_followable', async () => {
    vi.mocked(resolveTournamentFollow).mockResolvedValue('not_followable')
    const res = await POST(req('POST', { slug: 'lb-open', playerId: PLAYER, subscription: SUB }))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'not_followable' })
    expect(addTournamentWatcher).not.toHaveBeenCalled()
  })

  it('a full tournament: 429 tournament_full; one follower at its own follows: 429 follow_limit', async () => {
    vi.mocked(addTournamentWatcher).mockRejectedValueOnce(new WatcherLimitError('t-1'))
    const full = await POST(req('POST', { slug: 'lb-open', subscription: SUB }))
    expect(full.status).toBe(429)
    expect((await full.json()).code).toBe('tournament_full')

    vi.mocked(addTournamentWatcher).mockRejectedValueOnce(new FollowLimitError('t-1'))
    const mine = await POST(req('POST', { slug: 'lb-open', subscription: SUB }))
    expect(mine.status).toBe(429)
    expect((await mine.json()).code).toBe('follow_limit')
  })

  it('an endpoint of another device (different auth): 409 without a follow', async () => {
    vi.mocked(upsertPushSubscription).mockRejectedValue(new SubscriptionOwnershipError())
    const res = await POST(req('POST', { slug: 'lb-open', subscription: SUB }))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'device_owned_by_other' })
    expect(addTournamentWatcher).not.toHaveBeenCalled()
  })

  it('400 with a player and a team at once, a bad slug, a non-uuid id or an endpoint outside the allowlist', async () => {
    const bad = [
      { slug: 'lb-open', playerId: PLAYER, groupId: GROUP, subscription: SUB },
      { slug: 'LB Open', subscription: SUB },
      { slug: 'lb-open', playerId: 'p1', subscription: SUB },
      { slug: 'lb-open', subscription: { endpoint: 'https://victima.com/webhook', keys: SUB.keys } },
    ]
    for (const body of bad) expect((await POST(req('POST', body))).status).toBe(400)
    expect(resolveTournamentFollow).not.toHaveBeenCalled()
    expect(addTournamentWatcher).not.toHaveBeenCalled()
  })

  it('an unexpected error: 500, reported', async () => {
    vi.mocked(resolveTournamentFollow).mockRejectedValue(new Error('db down'))
    expect((await POST(req('POST', { slug: 'lb-open', subscription: SUB }))).status).toBe(500)
  })

  it('rate limit per follower and tournament: the 21st follow of one device in a minute gets 429 rate_limited, from any IP', async () => {
    for (let i = 0; i < 20; i++) expect((await POST(req('POST', { slug: 'lb-open', subscription: SUB }))).status).toBe(200)
    const over = await POST(req('POST', { slug: 'lb-open', subscription: SUB }))
    expect(over.status).toBe(429)
    expect((await over.json()).code).toBe('rate_limited')
    expect((await POST(req('POST', { slug: 'otro-torneo', subscription: SUB }))).status).toBe(200)
  })

  it('with a session the rate limit is the user, whatever device', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u-rl' } } })
    const device = (i: number) => ({ ...SUB, endpoint: `https://fcm.googleapis.com/fcm/send/u-rl-${i}` })
    for (let i = 0; i < 20; i++) expect((await POST(req('POST', { slug: 'lb-open', subscription: device(i) }))).status).toBe(200)
    expect((await POST(req('POST', { slug: 'lb-open', subscription: device(99) }))).status).toBe(429)
  })

  it("a club's wifi: 200 follows without a session behind one IP in an hour for one tournament; inventing more endpoints stops there", async () => {
    const ip = '203.0.113.9'
    const device = (i: number) => ({ ...SUB, endpoint: `https://fcm.googleapis.com/fcm/send/club-${i}` })
    for (let i = 0; i < 200; i++) {
      if (i > 0 && i % 50 === 0) clock += 61_000
      expect((await POST(req('POST', { slug: 'lb-open', subscription: device(i) }, ip))).status, `device ${i}`).toBe(200)
    }
    expect(checkRateLimitPersistente).toHaveBeenCalledWith(`push-follow-tournament-anonymous:${ip}:lb-open`, 200, 60 * 60_000)
    const invented = await POST(req('POST', { slug: 'lb-open', subscription: device(200) }, ip))
    expect(invented.status).toBe(429)
    expect((await invented.json()).code).toBe('rate_limited')
    expect((await POST(req('POST', { slug: 'otro-torneo', subscription: device(201) }, ip))).status).toBe(200)

    getUserMock.mockResolvedValue({ data: { user: { id: 'u-club' } } })
    vi.mocked(checkRateLimitPersistente).mockClear()
    expect((await POST(req('POST', { slug: 'lb-open', subscription: device(202) }, ip))).status).toBe(200)
    expect(checkRateLimitPersistente).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/push/follow-tournament', () => {
  it('without a session: the device proves possession and its follow goes, and the follow of its user too', async () => {
    vi.mocked(findOwnedSubscription).mockResolvedValue({ id: 'sub-1', user_id: 'u-1' })
    const res = await DELETE(req('DELETE', { slug: 'lb-open', groupId: GROUP, subscription: PROOF }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ following: false })
    expect(findOwnedSubscription).toHaveBeenCalledWith(expect.anything(), SUB.endpoint, SUB.keys.auth)
    expect(removeTournamentFollow).toHaveBeenCalledWith(expect.anything(), { slug: 'lb-open', groupId: GROUP }, { subscriptionIds: ['sub-1'], userIds: ['u-1'] }, undefined)
  })

  it('with a session and no subscription: the user follow goes', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u-9' } } })
    expect((await DELETE(req('DELETE', { slug: 'lb-open', playerId: PLAYER }))).status).toBe(200)
    expect(removeTournamentFollow).toHaveBeenCalledWith(expect.anything(), { slug: 'lb-open', playerId: PLAYER }, { subscriptionIds: [], userIds: ['u-9'] }, undefined)
  })

  it('a device that is not this one (wrong auth) without a session: 404, nothing removed', async () => {
    vi.mocked(findOwnedSubscription).mockResolvedValue(null)
    expect((await DELETE(req('DELETE', { slug: 'lb-open', subscription: PROOF }))).status).toBe(404)
    expect(removeTournamentFollow).not.toHaveBeenCalled()
  })

  it('without a session or a subscription: 400', async () => {
    expect((await DELETE(req('DELETE', { slug: 'lb-open' }))).status).toBe(400)
    expect(removeTournamentFollow).not.toHaveBeenCalled()
  })

  it('a late "Dejar de seguir" removes only follows made before it was tapped, by the device clock', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u-9' } } })
    expect((await DELETE(req('DELETE', { slug: 'lb-open', groupId: GROUP, tappedMsAgo: 90_000 }))).status).toBe(200)
    expect(removeTournamentFollow).toHaveBeenCalledWith(
      expect.anything(), { slug: 'lb-open', groupId: GROUP }, { subscriptionIds: [], userIds: ['u-9'] }, new Date(clock - 90_000).toISOString(),
    )
    vi.mocked(removeTournamentFollow).mockClear()
    expect((await DELETE(req('DELETE', { slug: 'lb-open' }))).status).toBe(200)
    expect(vi.mocked(removeTournamentFollow).mock.calls[0][3]).toBeUndefined()
    for (const tappedMsAgo of [-1, 1.5, '90000']) {
      expect((await DELETE(req('DELETE', { slug: 'lb-open', tappedMsAgo }))).status, String(tappedMsAgo)).toBe(400)
    }
  })

  it('a slow "Dejar de seguir" removes nothing followed after the server sent the notification it was tapped on', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u-9' } } })
    const createdBefore = () => vi.mocked(removeTournamentFollow).mock.calls.at(-1)?.[3]
    expect((await DELETE(req('DELETE', { slug: 'lb-open', tappedMsAgo: 0, sentAt: clock - 60_000 }))).status).toBe(200)
    expect(createdBefore()).toBe(new Date(clock - 60_000).toISOString())
    expect((await DELETE(req('DELETE', { slug: 'lb-open', tappedMsAgo: 90_000, sentAt: clock - 60_000 }))).status).toBe(200)
    expect(createdBefore()).toBe(new Date(clock - 90_000).toISOString())
    expect((await DELETE(req('DELETE', { slug: 'lb-open', sentAt: clock + 60_000 }))).status).toBe(200)
    expect(createdBefore()).toBe(new Date(clock).toISOString())
    for (const sentAt of [-1, 1.5, 'ayer']) {
      expect((await DELETE(req('DELETE', { slug: 'lb-open', tappedMsAgo: 0, sentAt }))).status, String(sentAt)).toBe(400)
    }
  })

  it('a failed delete: 500, so the client retries', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u-9' } } })
    vi.mocked(removeTournamentFollow).mockRejectedValue(new Error('db down'))
    expect((await DELETE(req('DELETE', { slug: 'lb-open' }))).status).toBe(500)
  })
})
