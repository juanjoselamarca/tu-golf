import { describe, expect, it, vi } from 'vitest'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import {
  fetchMemberTournamentIds,
  getTournamentAccess,
  memberTournamentIdsWith,
  ownedOrMemberFilter,
  TournamentAccessReadError,
} from './access'
import { ALL_PERMISSIONS, fakeAccessDb } from './__fixtures__/tournament-access'

const T = { id: 't1' }
const owners = { t1: 'owner' }

describe('getTournamentAccess', () => {
  it('owner gets the permissions of the owner role read from the database', async () => {
    const access = await getTournamentAccess(fakeAccessDb({ owners }), T, 'owner')
    expect(access.role).toBe('owner')
    expect(ALL_PERMISSIONS.every((p) => access.can(p))).toBe(true)
  })

  it('admin member gets the permissions of its role', async () => {
    const svc = fakeAccessDb({ owners, members: [{ tournament_id: 't1', user_id: 'max', role: 'admin' }] })
    const access = await getTournamentAccess(svc, T, 'max')
    expect(access.role).toBe('admin')
    expect(access.can('play.run')).toBe(true)
  })

  it('the map lives in the database: a role without a permission does not get it', async () => {
    const svc = fakeAccessDb({
      owners,
      roles: { owner: ALL_PERMISSIONS, viewer: ['tournament.view'] },
      members: [{ tournament_id: 't1', user_id: 'ana', role: 'viewer' }],
    })
    const access = await getTournamentAccess(svc, T, 'ana')
    expect(access.can('tournament.view')).toBe(true)
    expect(access.can('tournament.edit')).toBe(false)
  })

  it('a member of another tournament or a stranger gets nothing', async () => {
    const svc = fakeAccessDb({ owners, members: [{ tournament_id: 't2', user_id: 'max', role: 'admin' }] })
    const access = await getTournamentAccess(svc, T, 'max')
    expect(access.role).toBeNull()
    expect(access.can('tournament.view')).toBe(false)
  })

  it('without a session there is no access and no read', async () => {
    const access = await getTournamentAccess(fakeAccessDb({ error: { message: 'down' } }), T, null)
    expect(access.can('tournament.view')).toBe(false)
  })

  it('a failed read throws instead of answering "no access"', async () => {
    const svc = fakeAccessDb({ error: { message: 'down' } })
    await expect(getTournamentAccess(svc, T, 'owner')).rejects.toBeInstanceOf(TournamentAccessReadError)
    await expect(getTournamentAccess(svc, T, 'max')).rejects.toBeInstanceOf(TournamentAccessReadError)
  })

  it('before the members migration the owner keeps every permission and nobody else gets any', async () => {
    const svc = fakeAccessDb({ owners, rpcMissing: true, members: [{ tournament_id: 't1', user_id: 'max', role: 'admin' }] })
    const owner = await getTournamentAccess(svc, T, 'owner')
    expect(owner.role).toBe('owner')
    expect(ALL_PERMISSIONS.every((p) => owner.can(p))).toBe(true)
    expect((await getTournamentAccess(svc, T, 'max')).can('tournament.view')).toBe(false)
    expect((await getTournamentAccess(svc, { id: 'gone' }, 'owner')).can('tournament.view')).toBe(false)
  })

  it('before the members migration a failed owner read still throws', async () => {
    const svc = fakeAccessDb({ owners, rpcMissing: true, error: { message: 'down' } })
    await expect(getTournamentAccess(svc, T, 'owner')).rejects.toBeInstanceOf(TournamentAccessReadError)
  })
})

describe('fetchMemberTournamentIds', () => {
  it('lists the tournaments where the user is a member', async () => {
    const svc = fakeAccessDb({
      members: [
        { tournament_id: 't1', user_id: 'max', role: 'admin' },
        { tournament_id: 't2', user_id: 'ana', role: 'admin' },
      ],
    })
    expect(await fetchMemberTournamentIds(svc, 'max')).toEqual(['t1'])
  })

  it('a failed read throws', async () => {
    await expect(fetchMemberTournamentIds(fakeAccessDb({ error: { message: 'down' } }), 'max')).rejects.toBeInstanceOf(
      TournamentAccessReadError,
    )
  })
})

describe('memberTournamentIdsWith', () => {
  it('only the member tournaments where the role holds every permission asked for', async () => {
    const svc = fakeAccessDb({
      owners: { t1: 'owner', t2: 'owner', t3: 'max' },
      roles: { owner: ALL_PERMISSIONS, admin: ALL_PERMISSIONS, editor: ['tournament.view', 'tournament.edit'] },
      members: [
        { tournament_id: 't1', user_id: 'max', role: 'admin' },
        { tournament_id: 't2', user_id: 'max', role: 'editor' },
      ],
    })
    expect(await memberTournamentIdsWith(svc, 'max', ['tournament.edit', 'members.manage'])).toEqual(['t1'])
  })
})

describe('ownedOrMemberFilter', () => {
  const members = [{ tournament_id: 't1', user_id: 'max', role: 'admin' }, { tournament_id: 't2', user_id: 'max', role: 'admin' }]

  it('owned rows or rows pointing at a member tournament', async () => {
    expect(await ownedOrMemberFilter(fakeAccessDb({ members }), 'max', ['torneo_primero', 'torneo_segundo'])).toBe(
      'organizer_id.eq.max,torneo_primero.in.(t1,t2),torneo_segundo.in.(t1,t2)',
    )
  })

  it('no memberships: owned rows only', async () => {
    expect(await ownedOrMemberFilter(fakeAccessDb({ members }), 'ana', ['id'])).toBe('organizer_id.eq.ana')
  })

  it('a failed member read lists owned rows only and is reported', async () => {
    expect(await ownedOrMemberFilter(fakeAccessDb({ error: { message: 'down' } }), 'max', ['id'])).toBe('organizer_id.eq.max')
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'tournaments.member_ids' }))
  })
})

describe('fetchMemberTournamentIds without the table', () => {
  it('is empty while the migration is not applied', async () => {
    const svc = { from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { code: 'PGRST205', message: 'x' } }) }) }) }
    expect(await fetchMemberTournamentIds(svc as never, 'max')).toEqual([])
  })
})
