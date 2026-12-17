import { describe, it, expect, vi, beforeEach } from 'vitest'

const syncPushOnOpen = vi.hoisted(() => vi.fn())
const followRound = vi.hoisted(() => vi.fn())
const followTournament = vi.hoisted(() => vi.fn())
const getFollowedRounds = vi.hoisted(() => vi.fn())
const getFollowedTournaments = vi.hoisted(() => vi.fn())
vi.mock('@/lib/push-notifications', () => ({ syncPushOnOpen }))
vi.mock('@/lib/round-notifications', () => ({ followRound, getFollowedRounds }))
vi.mock('@/lib/tournament-notifications', () => ({ followTournament, getFollowedTournaments }))

import { followAgain, renewPushOnOpen } from './follow-again'

const ronda = { codigo: 'ABC123', courseName: 'C.G. Los Leones', followedAt: 1 }
const torneo = { kind: 'torneo', slug: 'lb-open' } as never

beforeEach(() => {
  vi.clearAllMocks()
  getFollowedRounds.mockReturnValue([ronda])
  getFollowedTournaments.mockReturnValue([torneo])
  followRound.mockResolvedValue('ok')
  followTournament.mockResolvedValue('ok')
})

describe('renewPushOnOpen', () => {
  it('con el registro renovado vuelve a seguir las rondas y torneos de este dispositivo', async () => {
    syncPushOnOpen.mockResolvedValue('recuperado')
    await expect(renewPushOnOpen('u1')).resolves.toBe('recuperado')
    expect(syncPushOnOpen).toHaveBeenCalledWith('u1', { stopped: expect.any(Function) })
    expect(followRound).toHaveBeenCalledWith('ABC123', 'C.G. Los Leones')
    expect(followTournament).toHaveBeenCalledWith(torneo)
  })

  it.each(['confirmado', 'al-dia', 'apagado', 'fallo', 'espera'])('con «%s» no vuelve a seguir nada', async (r) => {
    syncPushOnOpen.mockResolvedValue(r)
    await renewPushOnOpen('u1')
    expect(followRound).not.toHaveBeenCalled()
    expect(followTournament).not.toHaveBeenCalled()
  })

  it('un cierre de sesión entre medio no vuelve a seguir nada', async () => {
    syncPushOnOpen.mockResolvedValue('recuperado')
    await renewPushOnOpen('u1', () => true)
    expect(followRound).not.toHaveBeenCalled()
  })
})

describe('followAgain', () => {
  it('lo que falló por algo pasajero queda pendiente; lo demás sale', async () => {
    followRound.mockResolvedValue('rate_limited')
    followTournament.mockResolvedValue('not_found')
    const pending = { rounds: [ronda], tournaments: [torneo] }
    await followAgain(pending, () => false)
    expect(pending).toEqual({ rounds: [ronda], tournaments: [] })
  })
})
