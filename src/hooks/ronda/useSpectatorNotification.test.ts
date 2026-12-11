import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

vi.mock('@/lib/push-notifications', () => ({
  isPushSupported: () => false,
  getCurrentPushSubscription: async () => null,
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
const clearSpectatorNotification = vi.fn(async (_codigo: string) => {})
vi.mock('@/lib/round-notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/round-notifications')>()),
  clearSpectatorNotification: (codigo: string) => clearSpectatorNotification(codigo),
}))

import { useSpectatorNotification } from './useSpectatorNotification'
import { getFollowedRounds } from '@/lib/round-notifications'

const options = { codigo: 'ABC123', courseName: 'Los Leones', players: [], totalHoles: 9, hoyosCerrados: 0, isFinished: false, formato: null }
const fetchMock = vi.fn(async () => ({ ok: true, status: 200 }))
let worker: EventTarget
const stoppedFromNotification = (ok: boolean) => act(() => {
  worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123', ok } }))
})

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.setItem('golfers-followed-rounds', JSON.stringify([{ codigo: 'ABC123', courseName: 'Los Leones', followedAt: 1 }]))
  worker = new EventTarget()
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: worker })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('useSpectatorNotification and a stop from the notification', () => {
  it('stopped on the server, it leaves this device list and its notification, with no call of its own', async () => {
    renderHook(() => useSpectatorNotification(options))
    stoppedFromNotification(true)
    await act(() => new Promise(resolve => setTimeout(resolve, 20)))
    expect(getFollowedRounds()).toEqual([])
    expect(clearSpectatorNotification).toHaveBeenCalledWith('ABC123')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('not stopped on the server, it stays followed and this page does not touch it', async () => {
    renderHook(() => useSpectatorNotification(options))
    stoppedFromNotification(false)
    await act(() => new Promise(resolve => setTimeout(resolve, 20)))
    expect(getFollowedRounds().map(r => r.codigo)).toEqual(['ABC123'])
    expect(clearSpectatorNotification).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
