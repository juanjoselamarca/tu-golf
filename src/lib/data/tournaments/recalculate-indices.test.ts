import { describe, it, expect, vi, beforeEach } from 'vitest'
import { recalculateIndices } from './recalculate-indices'
import { recalcularIndice, reportarFallaDelHistorial } from './historial-del-cierre-pasos'

vi.mock('./historial-del-cierre-pasos', () => ({
  recalcularIndice: vi.fn(async () => undefined),
  reportarFallaDelHistorial: vi.fn(async () => undefined),
}))

beforeEach(() => {
  vi.mocked(recalcularIndice).mockReset().mockResolvedValue(undefined)
  vi.mocked(reportarFallaDelHistorial).mockClear()
})

describe('recalculateIndices', () => {
  it('one player at a time: the next starts when the previous one finished', async () => {
    let finishA!: () => void
    vi.mocked(recalcularIndice).mockImplementationOnce(() => new Promise<void>(ok => { finishA = ok }))
    const running = recalculateIndices('t1', ['a', 'b'])
    await vi.waitFor(() => expect(recalcularIndice).toHaveBeenCalledWith('a'))
    expect(recalcularIndice).not.toHaveBeenCalledWith('b')
    finishA()
    await running
    expect(vi.mocked(recalcularIndice).mock.calls).toEqual([['a'], ['b']])
  })

  it('a player that fails is reported and does not stop the rest', async () => {
    vi.mocked(recalcularIndice).mockImplementation(async id => { if (id === 'a') throw new Error('timeout') })
    await expect(recalculateIndices('t1', ['a', 'b'])).resolves.toBeUndefined()
    expect(reportarFallaDelHistorial).toHaveBeenCalledWith('Error: timeout', { tournamentId: 't1', userId: 'a' }, 'torneo.indice-tras-borrado')
    expect(recalcularIndice).toHaveBeenCalledWith('b')
  })
})
