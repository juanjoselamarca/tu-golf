import { describe, expect, it, vi } from 'vitest'
import { fakeAccessDb } from '@/lib/data/tournaments/__fixtures__/tournament-access'
import { denyWithoutPermission } from './tournament-access'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

const T = { id: 't1' }
const svc = fakeAccessDb({ owners: { t1: 'owner' }, members: [{ tournament_id: 't1', user_id: 'max', role: 'admin' }] })
const opts = { context: 'test' }

describe('denyWithoutPermission', () => {
  it('owner and admin pass', async () => {
    expect(await denyWithoutPermission(svc, T, 'owner', 'players.manage', opts)).toBeNull()
    expect(await denyWithoutPermission(svc, T, 'max', 'players.manage', opts)).toBeNull()
  })

  it('a stranger gets 403 with the body of the call site', async () => {
    const res = await denyWithoutPermission(svc, T, 'ana', 'players.manage', { ...opts, forbiddenBody: { error: 'x' } })
    expect(res?.status).toBe(403)
    expect(await res?.json()).toEqual({ error: 'x' })
  })

  it('a failed read is 503, not 403', async () => {
    const res = await denyWithoutPermission(fakeAccessDb({ error: { message: 'down' } }), T, 'owner', 'play.run', opts)
    expect(res?.status).toBe(503)
  })
})
