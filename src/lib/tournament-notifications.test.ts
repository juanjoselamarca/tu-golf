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

import {
  STOPPED_FOLLOWS_CACHE, dropFollowsStoppedFromNotifications, followTournament, forgetFollowedTournaments, getFollowedTournaments,
  isFollowingTournament, subscribeFollowedTournaments, unfollowTournament, unfollowedFromNotification,
} from './tournament-notifications'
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

describe('a follow stopped from its notification', () => {
  it('reads only the service worker message that names a tournament', () => {
    expect(unfollowedFromNotification({ type: 'UNFOLLOW_TOURNAMENT', follow: { ...PLAYER, extra: 'x' } })).toEqual(PLAYER)
    expect(unfollowedFromNotification({ type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123' })).toBeNull()
    expect(unfollowedFromNotification({ type: 'UNFOLLOW_TOURNAMENT', follow: {} })).toBeNull()
    expect(unfollowedFromNotification(null)).toBeNull()
  })

  it('leaves this device list while the board is open, without telling the server again', async () => {
    const worker = new EventTarget()
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: worker })
    await followTournament(PLAYER)
    await followTournament({ slug: 'lb-open' })
    fetchMock.mockClear()
    const stop = dropFollowsStoppedFromNotifications()
    worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_TOURNAMENT', follow: PLAYER } }))
    expect(isFollowingTournament(PLAYER)).toBe(false)
    expect(isFollowingTournament({ slug: 'lb-open' })).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
    stop()
    worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_TOURNAMENT', follow: { slug: 'lb-open' } } }))
    expect(isFollowingTournament({ slug: 'lb-open' })).toBe(true)
  })

  // Cache Storage as public/sw.js leaves it: one entry per follow stopped from its notification, the message as body.
  function stubKeptByServiceWorker(bodies: string[]) {
    const kept = new Map(bodies.map((body, i) => [`https://golfersplus.vercel.app/__dejar-de-seguir?i=${i}`, body]))
    const cache = {
      keys: async () => [...kept.keys()].map((url) => ({ url })),
      match: async (req: { url: string }) => (kept.has(req.url) ? { text: async () => kept.get(req.url)! } : undefined),
      delete: async (req: { url: string }) => kept.delete(req.url),
    }
    const open = vi.fn(async (_name: string) => cache)
    vi.stubGlobal('caches', { open })
    return { kept, open }
  }
  const stoppedBody = (follow: object) => JSON.stringify({ type: 'UNFOLLOW_TOURNAMENT', follow })
  const settle = () => new Promise((r) => setTimeout(r, 0))

  it('when the board opens, forgets what was stopped with the app closed, takes it out, and tells no server', async () => {
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: new EventTarget() })
    await followTournament(PLAYER)
    await followTournament({ slug: 'lb-open' })
    fetchMock.mockClear()
    const { kept, open } = stubKeptByServiceWorker([stoppedBody(PLAYER), 'not json'])
    dropFollowsStoppedFromNotifications()
    await settle()
    expect(open).toHaveBeenCalledWith(STOPPED_FOLLOWS_CACHE)
    expect(isFollowingTournament(PLAYER)).toBe(false)
    expect(isFollowingTournament({ slug: 'lb-open' })).toBe(true)
    expect(kept.size).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('the message also takes out what was kept, so a follow made again is not forgotten on the next open', async () => {
    const worker = new EventTarget()
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: worker })
    await followTournament(PLAYER)
    const { kept } = stubKeptByServiceWorker([])
    dropFollowsStoppedFromNotifications()
    await settle()
    kept.set('https://golfersplus.vercel.app/__dejar-de-seguir?slug=lb-open&playerId=p-1', stoppedBody(PLAYER))
    worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_TOURNAMENT', follow: PLAYER } }))
    await settle()
    expect(kept.size).toBe(0)
    await followTournament(PLAYER)
    dropFollowsStoppedFromNotifications()
    await settle()
    expect(isFollowingTournament(PLAYER)).toBe(true)
  })

  it('without Cache Storage, opening the board forgets nothing and does not throw', async () => {
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: new EventTarget() })
    await followTournament(PLAYER)
    vi.stubGlobal('caches', { open: async () => { throw new Error('SecurityError') } })
    dropFollowsStoppedFromNotifications()
    await settle()
    expect(isFollowingTournament(PLAYER)).toBe(true)
  })
})

describe('subscribeFollowedTournaments', () => {
  it('tells a view each time this device list changes, until its cleanup', async () => {
    const onChange = vi.fn()
    const stop = subscribeFollowedTournaments(onChange)
    await followTournament(PLAYER)
    expect(onChange).toHaveBeenCalledTimes(1)
    await unfollowTournament(PLAYER)
    expect(onChange).toHaveBeenCalledTimes(2)
    stop()
    await followTournament(PLAYER)
    expect(onChange).toHaveBeenCalledTimes(2)
  })
})

describe('forgetFollowedTournaments', () => {
  it('leaves no tournament, player or team followed on this device', async () => {
    await followTournament({ slug: 'abierto-los-leones' })
    await followTournament({ slug: 'abierto-los-leones', playerId: 'p1' })
    expect(getFollowedTournaments()).toHaveLength(2)
    const onChange = vi.fn()
    const stop = subscribeFollowedTournaments(onChange)
    forgetFollowedTournaments()
    stop()
    expect(getFollowedTournaments()).toEqual([])
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})
