import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const isPushSupported = vi.fn(() => true)
const ensurePushSubscription = vi.fn()
const getCurrentPushSubscription = vi.fn()
vi.mock('./push-notifications', () => ({
  isPushSupported: () => isPushSupported(),
  ensurePushSubscription: () => ensurePushSubscription(),
  getCurrentPushSubscription: () => getCurrentPushSubscription(),
}))
const postToServiceWorker = vi.fn(async (_message: unknown) => {})
vi.mock('./round-notifications', () => ({ postToServiceWorker: (m: unknown) => postToServiceWorker(m) }))
const captureError = vi.fn()
vi.mock('./error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import { followTournament, forgetFollowedTournaments, getFollowedTournaments, isFollowingTournament, unfollowTournament } from './tournament-notifications'
import { playerTag } from '@/golf/notifications/tournament-follow'

const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'P256', auth: 'AUTHSECRET' } }
const PLAYER = { slug: 'lb-open', playerId: 'p-1' }

const fetchMock = vi.fn()
const response = (status: number, body: unknown = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({ url, method: init.method, body: JSON.parse(init.body) }))

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  isPushSupported.mockReturnValue(true)
  ensurePushSubscription.mockResolvedValue(SUB)
  getCurrentPushSubscription.mockResolvedValue(SUB)
  fetchMock.mockResolvedValue(response(200))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('Notification', { permission: 'granted' })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('followTournament', () => {
  it('registers the subscription with the target and only then marks it as followed', async () => {
    expect(await followTournament({ ...PLAYER, extra: 'x' } as never)).toBe('ok')
    expect(calls()).toEqual([{ url: '/api/push/follow-tournament', method: 'POST', body: { ...PLAYER, subscription: SUB } }])
    expect(isFollowingTournament(PLAYER)).toBe(true)
    expect(isFollowingTournament({ slug: 'lb-open' })).toBe(false)
  })

  it('following again keeps one entry', async () => {
    await followTournament(PLAYER)
    await followTournament(PLAYER)
    expect(getFollowedTournaments()).toEqual([PLAYER])
  })

  it('a tournament no longer live, too many attempts or a full tournament say so; any other refusal is an error; nothing is marked', async () => {
    fetchMock.mockResolvedValueOnce(response(409, { code: 'tournament_not_live' }))
    expect(await followTournament(PLAYER)).toBe('not_live')
    fetchMock.mockResolvedValueOnce(response(429, { code: 'rate_limited' }))
    expect(await followTournament(PLAYER)).toBe('rate_limited')
    fetchMock.mockResolvedValueOnce(response(429, { code: 'tournament_full' }))
    expect(await followTournament(PLAYER)).toBe('full')
    fetchMock.mockResolvedValueOnce(response(429, { code: 'follow_limit' }))
    expect(await followTournament(PLAYER)).toBe('full')
    fetchMock.mockResolvedValueOnce(response(409, { code: 'not_followable' }))
    expect(await followTournament(PLAYER)).toBe('error')
    fetchMock.mockResolvedValueOnce(response(429))
    expect(await followTournament(PLAYER)).toBe('error')
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await followTournament(PLAYER)).toBe('error')
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(getFollowedTournaments()).toEqual([])
  })

  it('without push support or with permission denied, the server is never called', async () => {
    isPushSupported.mockReturnValue(false)
    expect(await followTournament(PLAYER)).toBe('unsupported')
    isPushSupported.mockReturnValue(true)
    ensurePushSubscription.mockResolvedValue(null)
    vi.stubGlobal('Notification', { permission: 'denied' })
    expect(await followTournament(PLAYER)).toBe('permission_denied')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('unfollowTournament', () => {
  it('sends the device proof (never p256dh), clears its notification and forgets the follow', async () => {
    await followTournament(PLAYER)
    fetchMock.mockClear()
    expect(await unfollowTournament(PLAYER)).toBe(true)
    expect(calls()).toEqual([{ url: '/api/push/follow-tournament', method: 'DELETE', body: { ...PLAYER, subscription: { endpoint: SUB.endpoint, keys: { auth: SUB.keys.auth } } } }])
    expect(postToServiceWorker).toHaveBeenCalledWith({ type: 'CLEAR_NOTIFICATION', payload: { tag: playerTag('p-1') } })
    expect(isFollowingTournament(PLAYER)).toBe(false)
  })

  it('a 404 (the server no longer has it) counts as done', async () => {
    fetchMock.mockResolvedValue(response(404))
    expect(await unfollowTournament(PLAYER)).toBe(true)
  })

  it('without a subscription and without a session (400) nothing pushes to this device: done at once, not retried', async () => {
    await followTournament(PLAYER)
    getCurrentPushSubscription.mockResolvedValue(null)
    fetchMock.mockClear()
    fetchMock.mockResolvedValue(response(400))
    expect(await unfollowTournament(PLAYER)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(isFollowingTournament(PLAYER)).toBe(false)
  })

  it('with a subscription a 400 is still a failure: the follow comes back', async () => {
    await followTournament(PLAYER)
    vi.useFakeTimers()
    fetchMock.mockResolvedValue(response(400))
    const done = unfollowTournament(PLAYER)
    await vi.runAllTimersAsync()
    expect(await done).toBe(false)
    expect(isFollowingTournament(PLAYER)).toBe(true)
  })

  it('retries three times; without the server OK the follow comes back and it says so', async () => {
    await followTournament(PLAYER)
    vi.useFakeTimers()
    fetchMock.mockResolvedValue(response(500))
    const done = unfollowTournament(PLAYER)
    await vi.runAllTimersAsync()
    expect(await done).toBe(false)
    expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'DELETE')).toHaveLength(3)
    expect(isFollowingTournament(PLAYER)).toBe(true)
    expect(captureError).toHaveBeenCalled()
  })
})

describe('forgetFollowedTournaments', () => {
  it('leaves no tournament, player or team followed on this device', async () => {
    await followTournament({ slug: 'abierto-los-leones' })
    await followTournament({ slug: 'abierto-los-leones', playerId: 'p1' })
    expect(getFollowedTournaments()).toHaveLength(2)
    forgetFollowedTournaments()
    expect(getFollowedTournaments()).toEqual([])
  })
})
