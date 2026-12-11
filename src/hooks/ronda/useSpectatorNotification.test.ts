import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

vi.mock('@/lib/push-notifications', () => ({
  isPushSupported: () => false,
  getCurrentPushSubscription: async () => null,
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
    const kept = new Map([['https://golfersplus.vercel.app/__ronda-detenida?codigo=ABC123', JSON.stringify({ rondaCodigo: 'ABC123', stoppedAt: 2 })]])
    vi.stubGlobal('caches', { open: async () => ({
      keys: async () => [...kept.keys()].map(url => ({ url })),
      match: async (req: { url: string }) => ({ text: async () => kept.get(req.url)! }),
      delete: async (req: { url: string }) => kept.delete(req.url),
    }) })
    renderHook(() => useSpectatorNotification(options))
    await settle()
    expect(getFollowedRounds()).toEqual([])
  })
})
