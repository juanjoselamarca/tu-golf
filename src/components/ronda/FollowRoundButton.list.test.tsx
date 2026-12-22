import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'

vi.mock('@/lib/push-notifications', () => ({
  getPushSupportStatus: () => ({ supported: true }),
  isPushSupported: () => false,
  getCurrentPushSubscription: async () => null,
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
const followRound = vi.fn()
vi.mock('@/lib/round-notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/round-notifications')>()),
  followRound: (codigo: string, courseName: string) => followRound(codigo, courseName),
  showSpectatorNotification: vi.fn(async () => {}),
}))

import { FollowRoundButton } from './FollowRoundButton'
import { useSpectatorNotification } from '@/hooks/ronda/useSpectatorNotification'
import { cleanupFollowedRounds, forgetFollowedRounds, getFollowedRounds } from '@/lib/round-notifications'

const props = { codigo: 'ABC123', courseName: 'Los Leones', players: [], hoyosCerrados: 0, totalHoles: 9, formato: null }
const button = () => screen.getByRole('button')
let worker: EventTarget
const stoppedFromNotification = (ok: boolean) => act(() => {
  worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123', ok } }))
})
const followTwoRounds = () => localStorage.setItem('golfers-followed-rounds', JSON.stringify([
  { codigo: 'ABC123', courseName: 'Los Leones', followedAt: 1 },
  { codigo: 'XYZ789', courseName: 'Valle Escondido', followedAt: 2 },
]))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  followRound.mockResolvedValue('ok')
  worker = new EventTarget()
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: worker })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true })))
})
afterEach(() => vi.unstubAllGlobals())

function RoundPage() {
  useSpectatorNotification({ ...props, isFinished: false })
  return <FollowRoundButton {...props} />
}

describe('FollowRoundButton and this device list', () => {
  it('after a tap here, signing out turns it back to «Seguir» without leaving the page', async () => {
    render(<FollowRoundButton {...props} />)
    fireEvent.click(button())
    await waitFor(() => expect(button().textContent).toBe('Siguiendo'))
    act(() => { forgetFollowedRounds() })
    expect(button().textContent).toBe('Seguir')
  })

  it('stopped from its notification, it stays «Seguir» when the feed later cleans up the list', () => {
    followTwoRounds()
    render(<FollowRoundButton {...props} />)
    expect(button().textContent).toBe('Siguiendo')
    stoppedFromNotification(true)
    expect(button().textContent).toBe('Seguir')
    expect(getFollowedRounds().map(r => r.codigo)).toEqual(['XYZ789'])
    act(() => { cleanupFollowedRounds(['ABC123']) })
    expect(button().textContent).toBe('Seguir')
  })

  it('a stop from its notification the server did not take stays «Siguiendo», on the list, also on the round page', async () => {
    followTwoRounds()
    render(<RoundPage />)
    stoppedFromNotification(false)
    await act(() => new Promise(resolve => setTimeout(resolve, 20)))
    expect(button().textContent).toBe('Siguiendo')
    expect(getFollowedRounds().map(r => r.codigo)).toEqual(['ABC123', 'XYZ789'])
    expect(vi.mocked(fetch)).not.toHaveBeenCalled()
  })
})
