import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
vi.mock('@/components/share/useShare', () => ({ useShare: () => ({ compartir: vi.fn(), puede: false }) }))
vi.mock('@/lib/push-notifications', () => ({ getPushSupportStatus: () => ({ supported: true }) }))
import LiveHeader from './LiveHeader'

const torneo = (live: boolean) => ({
  id: 't', slug: 'copa', name: 'Copa', format: 'match_play', modo: 'neto', hole_count: 9, total_rounds: 1, par_total: 36,
  status: live ? 'in_progress' : 'closed', date_start: '2026-11-30', date_end: '2026-11-30', live,
}) as never

describe('LiveHeader — indicador «En vivo»', () => {
  it('torneo en curso: lo muestra', () => {
    render(<LiveHeader tournament={torneo(true)} lastUpdate={Date.now()} />)
    expect(screen.getByText('En vivo')).toBeTruthy()
  })
  it('torneo terminado (copa decidida): no dice «En vivo»', () => {
    render(<LiveHeader tournament={torneo(false)} lastUpdate={Date.now()} />)
    expect(screen.queryByText('En vivo')).toBeNull()
  })
})

describe('LiveHeader — «Seguir»', () => {
  it('only when the tournament can be followed now, next to share', () => {
    const { unmount } = render(<LiveHeader tournament={torneo(true)} lastUpdate={Date.now()} followable />)
    expect(screen.getByRole('button', { name: 'Seguir' })).toBeTruthy()
    unmount()
    render(<LiveHeader tournament={torneo(true)} lastUpdate={Date.now()} />)
    expect(screen.queryByRole('button', { name: 'Seguir' })).toBeNull()
  })
})
