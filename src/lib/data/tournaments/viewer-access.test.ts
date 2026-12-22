import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeAccessDb, type FakeAccessDb } from './__fixtures__/tournament-access'

let accessDb: FakeAccessDb = {}
const createAdminClient = vi.fn(() => fakeAccessDb(accessDb))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => createAdminClient() }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import { viewerCanOrFalse } from './viewer-access'

const T = { id: 't1' }

beforeEach(() => {
  vi.clearAllMocks()
  accessDb = { owners: { t1: 'owner' }, members: [{ tournament_id: 't1', user_id: 'admin', role: 'admin' }] }
})

describe('viewerCanOrFalse', () => {
  it('owner and admin hold the permission; a stranger does not', async () => {
    expect(await viewerCanOrFalse(T, 'owner', 'tournament.view', 'ctx')).toBe(true)
    expect(await viewerCanOrFalse(T, 'admin', 'tournament.view', 'ctx')).toBe(true)
    expect(await viewerCanOrFalse(T, 'stranger', 'tournament.view', 'ctx')).toBe(false)
  })

  it('without a session it does not read', async () => {
    expect(await viewerCanOrFalse(T, null, 'tournament.view', 'ctx')).toBe(false)
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('a failed read is false and reported, never thrown', async () => {
    accessDb = { error: { message: 'timeout' } }
    expect(await viewerCanOrFalse(T, 'owner', 'tournament.view', 'ctx')).toBe(false)
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'ctx', level: 'warning' }))
  })
})
