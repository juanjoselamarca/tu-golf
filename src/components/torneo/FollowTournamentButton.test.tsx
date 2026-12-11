import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { renderToString } from 'react-dom/server'

const supportStatus = { value: { supported: true } as { supported: boolean; reason?: string } }
vi.mock('@/lib/push-notifications', () => ({ getPushSupportStatus: () => supportStatus.value }))
const followTournament = vi.fn()
const unfollowTournament = vi.fn()
const isFollowingTournament = vi.fn()
vi.mock('@/lib/tournament-notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/tournament-notifications')>()),
  followTournament: (ref: unknown) => followTournament(ref),
  unfollowTournament: (ref: unknown) => unfollowTournament(ref),
  isFollowingTournament: (ref: unknown) => isFollowingTournament(ref),
}))
const requestPwaInstall = vi.fn()
vi.mock('@/components/PWAInstallBanner', () => ({ requestPwaInstall: (r: unknown) => requestPwaInstall(r) }))

import { FollowTournamentButton } from './FollowTournamentButton'
import { dropFollowsStoppedFromNotifications, forgetFollowedTournaments } from '@/lib/tournament-notifications'

const TEAM = { slug: 'lb-open', groupId: 'g-1' }
let worker: EventTarget

beforeEach(() => {
  vi.clearAllMocks()
  supportStatus.value = { supported: true }
  followTournament.mockResolvedValue('ok')
  unfollowTournament.mockResolvedValue(true)
  isFollowingTournament.mockReturnValue(false)
  worker = new EventTarget()
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: worker })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const button = () => screen.getByRole('button')

describe('FollowTournamentButton', () => {
  it('follows what it points at and then says «Siguiendo»', async () => {
    render(<FollowTournamentButton follow={TEAM} label="Seguir a la pareja" />)
    expect(button().textContent).toBe('Seguir a la pareja')
    fireEvent.click(button())
    await waitFor(() => expect(button().textContent).toBe('Siguiendo'))
    expect(followTournament).toHaveBeenCalledWith(TEAM)
  })

  it.each([
    ['not_live', 'No está en juego'],
    ['rate_limited', 'Intenta en un minuto'],
    ['full', 'Límite alcanzado'],
    ['error', 'No se pudo activar'],
  ])('when the server says %s it says why, and does not claim to follow', async (outcome, copy) => {
    followTournament.mockResolvedValue(outcome)
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    fireEvent.click(button())
    await waitFor(() => expect(button().textContent).toBe(copy))
    expect(screen.queryByText('Siguiendo')).toBeNull()
  })

  it('stops following only on the second tap, and stays «Siguiendo» if the server did not confirm', async () => {
    isFollowingTournament.mockReturnValue(true)
    unfollowTournament.mockResolvedValueOnce(false)
    render(<FollowTournamentButton follow={TEAM} />)
    expect(button().textContent).toBe('Siguiendo')
    fireEvent.click(button())
    expect(button().textContent).toBe('Dejar de seguir?')
    expect(unfollowTournament).not.toHaveBeenCalled()
    fireEvent.click(button())
    await waitFor(() => expect(button().textContent).toBe('No se pudo dejar de seguir'))
    expect(unfollowTournament).toHaveBeenCalledWith(TEAM)
  })

  it('«Dejar de seguir» from its notification turns it back to «Seguir»; another follow\'s does not', async () => {
    isFollowingTournament.mockReturnValue(true)
    render(<FollowTournamentButton follow={TEAM} />)
    act(() => { worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_TOURNAMENT', follow: { slug: 'lb-open', groupId: 'g-2' } } })) })
    expect(button().textContent).toBe('Siguiendo')
    act(() => { worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_TOURNAMENT', follow: TEAM } })) })
    expect(button().textContent).toBe('Seguir')
    expect(unfollowTournament).not.toHaveBeenCalled()
  })

  it('on an iPhone outside the app it opens the install banner for this tournament', () => {
    supportStatus.value = { supported: false, reason: 'ios_not_pwa' }
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} variant="onDark" />)
    fireEvent.click(button())
    expect(requestPwaInstall).toHaveBeenCalledWith({
      title: 'Instala Golfers+ para seguir el torneo',
      reason: 'Para recibir los avisos de este torneo, instala Golfers+.',
    })
    expect(followTournament).not.toHaveBeenCalled()
  })

  it('pointed at another team, it shows what this device follows for that one', async () => {
    const { rerender } = render(<FollowTournamentButton follow={TEAM} />)
    fireEvent.click(button())
    await waitFor(() => expect(button().textContent).toBe('Siguiendo'))
    rerender(<FollowTournamentButton follow={{ slug: 'lb-open', groupId: 'g-2' }} />)
    expect(button().textContent).toBe('Seguir')
  })

  it('when this device list changes without a tap here, it shows what the device follows now', async () => {
    isFollowingTournament.mockReturnValue(true)
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    expect(button().textContent).toBe('Siguiendo')
    isFollowingTournament.mockReturnValue(false)
    const kept = JSON.stringify({ type: 'UNFOLLOW_TOURNAMENT', follow: { slug: 'lb-open' } })
    vi.stubGlobal('caches', { open: async () => ({
      keys: async () => [{ url: 'k' }], match: async () => ({ text: async () => kept }), delete: async () => true,
    }) })
    act(() => { dropFollowsStoppedFromNotifications() })
    await waitFor(() => expect(button().textContent).toBe('Seguir'))
  })

  it('after a tap here, signing out turns it back to «Seguir» without leaving the board', async () => {
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    fireEvent.click(button())
    await waitFor(() => expect(button().textContent).toBe('Siguiendo'))
    act(() => { forgetFollowedTournaments() })
    expect(button().textContent).toBe('Seguir')
  })

  it('while it stops following it says «Un momento...», though the device list already dropped it', async () => {
    isFollowingTournament.mockReturnValue(true)
    let answer: (ok: boolean) => void = () => {}
    unfollowTournament.mockImplementation(() => {
      isFollowingTournament.mockReturnValue(false)
      forgetFollowedTournaments()
      return new Promise<boolean>((resolve) => { answer = resolve })
    })
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    fireEvent.click(button())
    fireEvent.click(button())
    expect(button().textContent).toBe('Un momento...')
    await act(async () => { answer(true) })
    expect(button().textContent).toBe('Seguir')
  })

  it('when the server does not confirm the stop, it says so and goes back to «Siguiendo»', async () => {
    vi.useFakeTimers()
    isFollowingTournament.mockReturnValue(true)
    let answer: (ok: boolean) => void = () => {}
    unfollowTournament.mockImplementation(() => {
      isFollowingTournament.mockReturnValue(false)
      forgetFollowedTournaments()
      return new Promise<boolean>((resolve) => { answer = resolve })
    })
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    fireEvent.click(button())
    fireEvent.click(button())
    await act(async () => {
      isFollowingTournament.mockReturnValue(true)
      forgetFollowedTournaments()
      answer(false)
    })
    expect(button().textContent).toBe('No se pudo dejar de seguir')
    act(() => { vi.advanceTimersByTime(3500) })
    expect(button().textContent).toBe('Siguiendo')
  })

  it('«Dejar de seguir?» withdraws itself after 3 seconds without a second tap', () => {
    vi.useFakeTimers()
    isFollowingTournament.mockReturnValue(true)
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    fireEvent.click(button())
    act(() => { vi.advanceTimersByTime(2999) })
    expect(button().textContent).toBe('Dejar de seguir?')
    act(() => { vi.advanceTimersByTime(1) })
    expect(button().textContent).toBe('Siguiendo')
    expect(unfollowTournament).not.toHaveBeenCalled()
  })

  it('a question asked again after a list change withdrew it lasts its full time', () => {
    vi.useFakeTimers()
    isFollowingTournament.mockReturnValue(true)
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    fireEvent.click(button())
    act(() => { vi.advanceTimersByTime(2000) })
    act(() => { forgetFollowedTournaments() })
    expect(button().textContent).toBe('Siguiendo')
    fireEvent.click(button())
    act(() => { vi.advanceTimersByTime(1500) })
    expect(button().textContent).toBe('Dejar de seguir?')
  })

  it('a list change while it asks «Dejar de seguir?» withdraws the question', () => {
    isFollowingTournament.mockReturnValue(true)
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    fireEvent.click(button())
    expect(button().textContent).toBe('Dejar de seguir?')
    isFollowingTournament.mockReturnValue(false)
    act(() => { forgetFollowedTournaments() })
    isFollowingTournament.mockReturnValue(true)
    act(() => { forgetFollowedTournaments() })
    expect(button().textContent).toBe('Siguiendo')
  })

  it('before it hydrates it keeps the height of the button, so the board does not jump when it appears', () => {
    const html = renderToString(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    expect(html).not.toContain('<button')
    expect(html).toContain('height:44px')
  })

  it('without push in the browser it shows nothing', () => {
    supportStatus.value = { supported: false, reason: 'no_push' }
    render(<FollowTournamentButton follow={{ slug: 'lb-open' }} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
