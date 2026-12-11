import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/torneo/ph/en-vivo' }))
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => ({ allowed: true, loading: false, tier: 'pro', signedIn: true }) }))
vi.mock('@/components/share/useShare', () => ({ useShare: () => ({ isSharing: false, share: vi.fn() }) }))
vi.mock('@/lib/push-notifications', () => ({ getPushSupportStatus: () => ({ supported: true }) }))

import LiveView, { type LiveViewProps } from './LiveView'
import { isFollowingTournament } from '@/lib/tournament-notifications'
import type { LiveTeam } from './types'

const tournament = (live: boolean) => ({
  id: 't1', slug: 'ph', name: 'Padre-Hijo', format: 'scramble', formato_juego: 'scramble', modo_juego: 'gross',
  hole_count: 9, total_rounds: 1, status: 'in_progress', live, follow: ['tournament', 'team'],
}) as unknown as LiveViewProps['tournament']
const pareja = {
  id: 'a', name: 'Lamarca', players: [{ id: 'p1', name: 'Juan José' }, { id: 'p2', name: 'Tomás' }],
  team_scores_per_hole: [], team_total: 20, vs_par: -2, thru: 5, clave_empate: '0#0', follow_group_id: 'g-1',
} as unknown as LiveTeam

let worker: EventTarget
beforeEach(() => {
  localStorage.clear()
  worker = new EventTarget()
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: worker })
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('/en-vivo — «Seguir»', () => {
  it('live: «Seguir» in the header and «Seguir a la pareja» in the open card', () => {
    render(<LiveView tournament={tournament(true)} players={[]} teams={[pareja]} categories={[]} groups={[]} />)
    expect(screen.getByRole('button', { name: 'Seguir' })).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { expanded: false })[0])
    expect(screen.getByRole('button', { name: 'Seguir a la pareja' })).toBeTruthy()
  })

  it('not live: neither', () => {
    render(<LiveView tournament={tournament(false)} players={[]} teams={[pareja]} categories={[]} groups={[]} />)
    fireEvent.click(screen.getAllByRole('button', { expanded: false })[0])
    expect(screen.queryByRole('button', { name: /^Seguir/ })).toBeNull()
  })

  it('a follow stopped from its notification leaves this device while the board is open', () => {
    localStorage.setItem('golfers-followed-tournaments', JSON.stringify([{ slug: 'ph', groupId: 'g-1' }, { slug: 'ph' }]))
    render(<LiveView tournament={tournament(true)} players={[]} teams={[pareja]} categories={[]} groups={[]} />)
    act(() => { worker.dispatchEvent(new MessageEvent('message', { data: { type: 'UNFOLLOW_TOURNAMENT', follow: { slug: 'ph', groupId: 'g-1' } } })) })
    expect(isFollowingTournament({ slug: 'ph', groupId: 'g-1' })).toBe(false)
    expect(isFollowingTournament({ slug: 'ph' })).toBe(true)
  })

  it('a follow stopped from its notification with the app closed: the board opens on «Seguir»', async () => {
    localStorage.setItem('golfers-followed-tournaments', JSON.stringify([{ slug: 'ph' }]))
    const kept = new Map([['https://golfersplus.vercel.app/__dejar-de-seguir?slug=ph', JSON.stringify({ type: 'UNFOLLOW_TOURNAMENT', follow: { slug: 'ph' } })]])
    vi.stubGlobal('caches', { open: async () => ({
      keys: async () => [...kept.keys()].map((url) => ({ url })),
      match: async (req: { url: string }) => ({ text: async () => kept.get(req.url) }),
      delete: async (req: { url: string }) => kept.delete(req.url),
    }) })
    render(<LiveView tournament={tournament(true)} players={[]} teams={[pareja]} categories={[]} groups={[]} />)
    expect(await screen.findByRole('button', { name: 'Seguir' })).toBeTruthy()
    expect(isFollowingTournament({ slug: 'ph' })).toBe(false)
  })
})
