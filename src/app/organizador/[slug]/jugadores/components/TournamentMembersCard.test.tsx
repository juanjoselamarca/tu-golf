// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { Profile } from '../hooks/useProfileSearch'
import type { useTournamentMembers } from '../hooks/useTournamentMembers'
import type { TournamentMembersPanel } from '@/lib/data/tournaments/members'

const search = vi.hoisted(() => ({
  state: { search: '', results: [] as Profile[], searching: false, failed: false, showResults: false },
  reset: vi.fn(),
}))
vi.mock('../hooks/useProfileSearch', () => ({
  useProfileSearch: () => ({
    ...search.state,
    dropdownRef: { current: null },
    setSearch: vi.fn(),
    setShowResults: vi.fn(),
    selectedProfile: null,
    setSelectedProfile: vi.fn(),
    reset: search.reset,
  }),
}))

import { TournamentMembersCard } from './TournamentMembersCard'
import { ADMIN_CAP_MESSAGE } from '../hooks/useTournamentMembers'
import { OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE } from '@/golf/billing/modo-por-plan'

type Members = ReturnType<typeof useTournamentMembers>

const OWNER = { userId: 'owner', name: 'Juanjo' }
const panelOf = (partial: Partial<TournamentMembersPanel> = {}): TournamentMembersPanel => ({
  owner: OWNER,
  members: [{ userId: 'max', role: 'admin', name: 'Max' }, { userId: 'ale', role: 'admin', name: null }],
  inEvent: false,
  canManage: true,
  canInvite: true,
  viewerId: 'max',
  ...partial,
})

function members(partial: Partial<Members> = {}): Members {
  return {
    loading: false, loadFailed: false, saving: false, error: null, panel: panelOf(), capReached: false,
    reload: vi.fn(async () => {}), invite: vi.fn(async () => true), remove: vi.fn(async () => true), clearError: vi.fn(),
    ...partial,
  }
}

const profile = (id: string, name: string): Profile => ({ id, name, email: `${id}@mail.cl`, indice: null })

beforeEach(() => {
  search.state = { search: '', results: [], searching: false, failed: false, showResults: false }
  search.reset.mockClear()
})

describe('TournamentMembersCard', () => {
  it('shows the owner as owner, without a remove action', () => {
    render(<TournamentMembersCard members={members()} />)
    const ownerRow = screen.getByText('Juanjo').closest('li') as HTMLElement
    expect(within(ownerRow).getByText('Dueño')).toBeTruthy()
    expect(within(ownerRow).queryByText('Quitar')).toBeNull()
  })

  it('hides remove on your own row and offers it on the others', () => {
    render(<TournamentMembersCard members={members()} />)
    const ownRow = screen.getByText(/Max/).closest('li') as HTMLElement
    expect(within(ownRow).getByText(/\(tú\)/)).toBeTruthy()
    expect(within(ownRow).queryByText('Quitar')).toBeNull()
    const otherRow = screen.getByText('Sin nombre').closest('li') as HTMLElement
    expect(within(otherRow).getByText('Quitar')).toBeTruthy()
  })

  it('removes after confirming', () => {
    const m = members()
    render(<TournamentMembersCard members={m} />)
    fireEvent.click(screen.getByText('Quitar'))
    expect(screen.getByText('¿Quitar a Sin nombre?')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Quitar'))
    expect(m.remove).toHaveBeenCalledWith('ale')
  })

  it('without members.manage shows the list read-only', () => {
    render(<TournamentMembersCard members={members({ panel: panelOf({ canManage: false }) })} />)
    expect(screen.queryByText('Quitar')).toBeNull()
    expect(screen.queryByLabelText('Invitar administrador')).toBeNull()
  })

  it('in an event says the change applies to both tournaments, also when confirming', () => {
    render(<TournamentMembersCard members={members({ panel: panelOf({ inEvent: true }) })} />)
    expect(screen.getByTestId('members-in-event').textContent).toMatch(/aplica a los dos torneos/)
    fireEvent.click(screen.getByText('Quitar'))
    expect(screen.getByText(/los dos torneos del evento/)).toBeTruthy()
  })

  it('with the cap reached explains why and hides the search', () => {
    render(<TournamentMembersCard members={members({ capReached: true })} />)
    expect(screen.getByTestId('members-cap').textContent).toContain(ADMIN_CAP_MESSAGE)
    expect(screen.queryByLabelText('Invitar administrador')).toBeNull()
  })

  it('with a free owner, an admin sees why inviting is closed instead of the search, and can still remove', () => {
    render(<TournamentMembersCard members={members({ panel: panelOf({ canInvite: false }) })} />)
    expect(screen.getByTestId('members-pro').textContent).toBe(OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE)
    expect(screen.queryByLabelText('Invitar administrador')).toBeNull()
    expect(screen.queryByRole('link', { name: /Conocer PRO/ })).toBeNull()
    expect(screen.getByText('Quitar')).toBeTruthy()
  })

  it('with a free owner, the owner gets the Pro upsell instead of the search', () => {
    render(<TournamentMembersCard members={members({ panel: panelOf({ canInvite: false, viewerId: 'owner' }) })} />)
    const pro = screen.getByTestId('members-pro')
    expect(within(pro).getByRole('link', { name: /Conocer PRO/ })).toBeTruthy()
    expect(within(pro).queryByText(OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE)).toBeNull()
    expect(screen.queryByLabelText('Invitar administrador')).toBeNull()
  })

  it('with a free owner and the cap reached, explains the plan, not the cap', () => {
    render(<TournamentMembersCard members={members({ capReached: true, panel: panelOf({ canInvite: false }) })} />)
    expect(screen.getByTestId('members-pro')).toBeTruthy()
    expect(screen.queryByTestId('members-cap')).toBeNull()
  })

  it('without members.manage shows nothing about the plan', () => {
    render(<TournamentMembersCard members={members({ panel: panelOf({ canManage: false, canInvite: false }) })} />)
    expect(screen.queryByTestId('members-pro')).toBeNull()
  })

  it('invites a found person and clears the search; existing members are marked, not offered', async () => {
    search.state = { search: 'ab', searching: false, failed: false, showResults: true, results: [profile('owner', 'Juanjo L'), profile('ale', 'Ale'), profile('new', 'Nacx')] }
    const m = members()
    render(<TournamentMembersCard members={m} />)
    const results = screen.getByRole('list', { name: 'Resultados' })
    expect(within(results).getByText('Ya es administrador')).toBeTruthy()
    expect(within(results).getAllByText('Invitar')).toHaveLength(1)
    fireEvent.click(within(results).getByText('Invitar'))
    expect(m.invite).toHaveBeenCalledWith('new')
    await vi.waitFor(() => expect(search.reset).toHaveBeenCalled())
  })

  it('says when the search finds nobody', () => {
    search.state = { search: 'zzz', searching: false, failed: false, showResults: true, results: [] }
    render(<TournamentMembersCard members={members()} />)
    expect(screen.getByText('Sin resultados para «zzz».')).toBeTruthy()
  })

  it('does not claim there are no results before the search can run', () => {
    search.state = { search: 'z', searching: false, failed: false, showResults: true, results: [] }
    render(<TournamentMembersCard members={members()} />)
    expect(screen.queryByText(/Sin resultados/)).toBeNull()
  })

  it('tells a failed search apart from an empty one', () => {
    search.state = { search: 'zzz', searching: false, failed: true, showResults: true, results: [] }
    render(<TournamentMembersCard members={members()} />)
    expect(screen.getByText('No se pudo buscar. Inténtalo de nuevo en un momento.')).toBeTruthy()
    expect(screen.queryByText(/Sin resultados/)).toBeNull()
  })

  it('shows the write error as an alert', () => {
    render(<TournamentMembersCard members={members({ error: 'No se pudo guardar.' })} />)
    expect(screen.getByRole('alert').textContent).toBe('No se pudo guardar.')
  })

  it('offers to retry when the first read failed', () => {
    const m = members({ loadFailed: true, panel: null })
    render(<TournamentMembersCard members={m} />)
    fireEvent.click(screen.getByText('Reintentar'))
    expect(m.reload).toHaveBeenCalled()
  })
})
