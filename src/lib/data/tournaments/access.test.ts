import { describe, expect, it } from 'vitest'
import { fetchMemberTournamentIds, getTournamentAccess, TournamentAccessReadError } from './access'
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
