// `cancel_tournament`: the organizer deletes a tournament before it starts or while it is played, never a closed one.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cancelTournament } from '../tournament-lifecycle-actions'
import { deleteTournament } from '@/lib/data/tournaments/lifecycle'
import { captureError } from '@/lib/error-tracking'
import type { Svc } from '../game-errors'
import type { TournamentAccess } from '@/lib/data/tournaments/access'

vi.mock('@/lib/data/tournaments/lifecycle', () => ({
  openTournament: vi.fn(), revertToDraft: vi.fn(), closeTournament: vi.fn(), reopenTournament: vi.fn(),
  reabrirTarjetaDelGrupo: vi.fn(), deleteTournament: vi.fn(),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => undefined) }))

const svc = {} as Svc
const owner: TournamentAccess = { role: 'owner', can: () => true }
const stranger: TournamentAccess = { role: null, can: () => false }

async function call(status: string, access = owner) {
  const res = await cancelTournament(svc, 't1', access, status)
  return { status: res.status, body: await res.json() as { error?: string; success?: boolean } }
}

beforeEach(() => {
  vi.mocked(deleteTournament).mockReset().mockResolvedValue('deleted')
  vi.mocked(captureError).mockClear()
})

describe('cancelTournament', () => {
  it('403 if not the organizer, without touching the database', async () => {
    expect((await call('in_progress', stranger)).status).toBe(403)
    expect(deleteTournament).not.toHaveBeenCalled()
  })

  it.each(['draft', 'open', 'in_progress'])('deletes a tournament in %s', async (status) => {
    expect(await call(status)).toEqual({ status: 200, body: { success: true } })
    expect(deleteTournament).toHaveBeenCalledWith(svc, 't1')
  })

  it.each(['closed', 'published'])('409 with the tournament %s, without touching the database', async (status) => {
    const r = await call(status)
    expect(r.status).toBe(409)
    expect(r.body.error).toBe('Un torneo cerrado no se puede eliminar.')
    expect(deleteTournament).not.toHaveBeenCalled()
  })

  it('409 if it got closed between the read and the delete', async () => {
    vi.mocked(deleteTournament).mockResolvedValue('closed')
    const r = await call('in_progress')
    expect(r.status).toBe(409)
    expect(r.body.error).toBe('Un torneo cerrado no se puede eliminar.')
  })

  it('500 and reported if the delete fails: it no longer answers success over a half delete', async () => {
    vi.mocked(deleteTournament).mockRejectedValue(new Error('boom'))
    const r = await call('in_progress')
    expect(r.status).toBe(500)
    expect(r.body.error).toBe('No se pudo eliminar el torneo')
    expect(captureError).toHaveBeenCalled()
  })
})
