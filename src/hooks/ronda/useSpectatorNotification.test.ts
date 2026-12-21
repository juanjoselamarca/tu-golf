import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const push = vi.hoisted(() => ({ supported: false }))
vi.mock('@/lib/push-notifications', () => ({
  isPushSupported: () => push.supported,
  getCurrentPushSubscription: async () => null,
  getNotifPrefs: () => ({ enabled: true, spectator: true, player: true }),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

import { useSpectatorNotification } from './useSpectatorNotification'
import { getFollowedRounds } from '@/lib/round-notifications'

const options = { codigo: 'ABC123', courseName: 'Los Leones', players: [], totalHoles: 9, hoyosCerrados: 0, isFinished: false, formato: null }
const fetchMock = vi.fn(async () => ({ ok: true, status: 200 }))
let worker: EventTarget
const stoppedFromNotification = (ok: boolean) => act(() => {
  worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123', ok } }))
})
const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 20)))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.setItem('golfers-followed-rounds', JSON.stringify([{ codigo: 'ABC123', courseName: 'Los Leones', followedAt: 1 }]))
  worker = new EventTarget()
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: worker })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('useSpectatorNotification and a stop from the notification', () => {
  it('stopped on the server, it leaves this device list, with no call of its own', async () => {
    renderHook(() => useSpectatorNotification(options))
    stoppedFromNotification(true)
    await settle()
    expect(getFollowedRounds()).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('not stopped on the server, it stays followed and this page does not touch it', async () => {
    renderHook(() => useSpectatorNotification(options))
    stoppedFromNotification(false)
    await settle()
    expect(getFollowedRounds().map(r => r.codigo)).toEqual(['ABC123'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stopped with the app closed, it is no longer followed once the round page opens', async () => {
    stubStoppedWithAppClosed()
    renderHook(() => useSpectatorNotification(options))
    await settle()
    expect(getFollowedRounds()).toEqual([])
  })
})

describe('useSpectatorNotification shows the round only once the stops are read', () => {
  const postMessage = vi.fn()
  const shows = () => postMessage.mock.calls.filter(([m]) => (m as { type: string }).type === 'SHOW_NOTIFICATION')
  const playing = { ...options, players: [{ nombre: 'Max', vsPar: 1, holesCompleted: 3, totalHoles: 9 }], hoyosCerrados: 3 }

  beforeEach(() => {
    push.supported = true
    vi.stubGlobal('Notification', { permission: 'granted' })
    worker = Object.assign(new EventTarget(), { ready: Promise.resolve({ active: { postMessage } }) })
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: worker })
  })
  afterEach(() => { push.supported = false })

  it('a round stopped with the app closed does not ring when its page opens with the round already loaded', async () => {
    stubStoppedWithAppClosed()
    renderHook(() => useSpectatorNotification(playing))
    await settle()
    expect(shows()).toEqual([])
  })

  it('a round still followed is shown', async () => {
    renderHook(() => useSpectatorNotification(playing))
    await settle()
    expect(shows()).toHaveLength(1)
  })

  it('a round still followed is shown 1.5 s after opening when Cache Storage never answers', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('caches', { open: () => new Promise(() => {}) })
      renderHook(() => useSpectatorNotification(playing))
      await act(() => vi.advanceTimersByTimeAsync(1_499))
      expect(shows()).toEqual([])
      await act(() => vi.advanceTimersByTimeAsync(1))
      expect(shows()).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

function stubStoppedWithAppClosed() {
  const kept = new Map([['https://golfersplus.vercel.app/__ronda-detenida?codigo=ABC123&at=2', JSON.stringify({ rondaCodigo: 'ABC123', stoppedAt: 2 })]])
  vi.stubGlobal('caches', { open: async () => ({
    keys: async () => [...kept.keys()].map(url => ({ url })),
    match: async (req: { url: string }) => ({ text: async () => kept.get(req.url)! }),
    delete: async (req: { url: string }) => kept.delete(req.url),
  }) })
}
