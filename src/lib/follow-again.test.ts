import { describe, it, expect, vi, beforeEach } from 'vitest'

const syncPushOnOpen = vi.hoisted(() => vi.fn())
const pushRenewalPending = vi.hoisted(() => vi.fn())
const settlePushRenewal = vi.hoisted(() => vi.fn())
const followRound = vi.hoisted(() => vi.fn())
const followTournament = vi.hoisted(() => vi.fn())
const getFollowedRounds = vi.hoisted(() => vi.fn())
const getFollowedTournaments = vi.hoisted(() => vi.fn())
vi.mock('@/lib/push-notifications', () => ({ syncPushOnOpen, pushRenewalPending, settlePushRenewal }))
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
  pushRenewalPending.mockReturnValue(true)
})

describe('renewPushOnOpen', () => {
  it.each(['recuperado', 'confirmado', 'al-dia'])('con la renovación pendiente y «%s» vuelve a seguir todo y la cierra', async (r) => {
    syncPushOnOpen.mockResolvedValue(r)
    await expect(renewPushOnOpen('u1')).resolves.toBe(r)
    expect(syncPushOnOpen).toHaveBeenCalledWith('u1', { stopped: expect.any(Function) })
    expect(followRound).toHaveBeenCalledWith('ABC123', 'C.G. Los Leones')
    expect(followTournament).toHaveBeenCalledWith(torneo)
    expect(settlePushRenewal).toHaveBeenCalledWith('u1', true)
  })

  it('lo que no se pudo volver a seguir deja la renovación pendiente para la próxima', async () => {
    syncPushOnOpen.mockResolvedValue('recuperado')
    followRound.mockResolvedValue('rate_limited')
    await renewPushOnOpen('u1')
    expect(settlePushRenewal).toHaveBeenCalledWith('u1', false)
  })

  it('sin renovación pendiente no vuelve a seguir nada', async () => {
    syncPushOnOpen.mockResolvedValue('confirmado')
    pushRenewalPending.mockReturnValue(false)
    await renewPushOnOpen('u1')
    expect(followRound).not.toHaveBeenCalled()
  })

  it.each(['apagado', 'fallo', 'espera', 'detenido'])('con «%s» (registro no guardado) no vuelve a seguir nada', async (r) => {
    syncPushOnOpen.mockResolvedValue(r)
    await renewPushOnOpen('u1')
    expect(followRound).not.toHaveBeenCalled()
    expect(settlePushRenewal).not.toHaveBeenCalled()
  })

  it('un cierre de sesión entre medio no vuelve a seguir nada ni cuenta el intento', async () => {
    syncPushOnOpen.mockResolvedValue('recuperado')
    await renewPushOnOpen('u1', () => true)
    expect(followRound).not.toHaveBeenCalled()
    expect(settlePushRenewal).not.toHaveBeenCalled()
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
