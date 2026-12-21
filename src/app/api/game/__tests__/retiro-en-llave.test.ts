// El retiro (WD/DQ) en un torneo con llave de match play adjudica el match en la misma acción (reconcilia la llave);
// sin llave, ni una consulta más. Plan de llaves §5 («Decidir»).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/data/tournaments/anotador-del-inscrito', () => ({ anotaLasTarjetasDeLosInscritos: vi.fn(async () => true) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const mockReconciliar = vi.fn()
vi.mock('@/lib/data/tournaments/llave-reconciliar', () => ({ reconciliarLaLlave: (...a: unknown[]) => mockReconciliar(...a) }))
const mockDeshacerPorRetiro = vi.fn()
vi.mock('@/lib/data/tournaments/llave-decidir', () => ({
  AVISO_RETIRO_EN_LA_LLAVE: 'aviso-llave',
  deshacerAdjudicacionesPorRetiro: (...a: unknown[]) => mockDeshacerPorRetiro(...a),
}))

import { disqualifyPlayer, reinstatePlayer, withdrawPlayer } from '../player-status-actions'
import type { TournamentAccess } from '@/lib/data/tournaments/access'

let bracketMode: string | null
let sinColumna: boolean
let lecturas: string[]
function svcFalso() {
  return {
    from: (tabla: string) => ({
      select: (columnas: string) => ({
        in: () => ({
          eq: async () => {
            lecturas.push(`${tabla}:${columnas}`)
            if (sinColumna && columnas.includes('bracket_mode')) return { data: null, error: { code: '42703', message: 'column tournaments_1.bracket_mode does not exist' } }
            const conLlave = columnas.includes('bracket_mode') ? { tournaments: { bracket_mode: bracketMode } } : {}
            return { data: [{ id: 'p1', user_id: 'u1', status: 'withdrawn', ...conLlave }], error: null }
          },
        }),
      }),
      update: () => {
        const q = { in: () => q, eq: () => q, select: () => ({ then: (r: (x: unknown) => unknown) => r({ data: [{ id: 'p1' }], error: null }) }) }
        return q
      },
    }),
  } as never
}
const org: TournamentAccess = { role: 'owner', can: () => true } as TournamentAccess

beforeEach(() => {
  bracketMode = 'single_elimination'
  sinColumna = false
  lecturas = []
  mockReconciliar.mockReset().mockResolvedValue({ ok: true })
  mockDeshacerPorRetiro.mockReset().mockResolvedValue({ deshechas: 0, alComite: 0 })
})

describe('retiro con llave de match play', () => {
  it('WD con el torneo en juego → reconcilia la llave (adjudica) antes de responder', async () => {
    const res = await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(mockReconciliar).toHaveBeenCalledWith(expect.anything(), 'T1')
  })

  it('DQ también adjudica', async () => {
    await disqualifyPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(mockReconciliar).toHaveBeenCalledTimes(1)
  })

  it('deshacer el WD deshace la adjudicación automática de ese retiro y pone al día la llave', async () => {
    mockDeshacerPorRetiro.mockResolvedValue({ deshechas: 1, alComite: 0 })
    const res = await reinstatePlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, status: 'approved' })
    expect(mockDeshacerPorRetiro).toHaveBeenCalledWith(expect.anything(), 'T1', ['p1'])
    expect(mockReconciliar).toHaveBeenCalledWith(expect.anything(), 'T1')
  })

  it('deshacer el WD sin adjudicación que deshacer (o del comité) → nada más, sin reconciliar', async () => {
    const res = await reinstatePlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(await res.json()).toEqual({ success: true, status: 'approved' })
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('deshacer el WD con el match ya seguido en la llave → 200 con el aviso de que lo corrige el organizador', async () => {
    mockDeshacerPorRetiro.mockResolvedValue({ deshechas: 0, alComite: 1 })
    const res = await reinstatePlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, status: 'approved', aviso: 'aviso-llave' })
  })

  it('deshacer el WD sin llave → ni lo intenta', async () => {
    bracketMode = null
    await reinstatePlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(mockDeshacerPorRetiro).not.toHaveBeenCalled()
  })

  it('torneo sin empezar → no reconcilia (no hay cruces en juego)', async () => {
    await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'open', { player_id: 'p1' })
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('torneo sin llave → igual que siempre: una sola lectura, sin reconciliar', async () => {
    bracketMode = null
    expect((await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })).status).toBe(200)
    expect(lecturas).toHaveLength(1)
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('base sin la columna de la llave → relee sin ella y el retiro funciona como siempre', async () => {
    sinColumna = true
    expect((await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })).status).toBe(200)
    expect(lecturas).toEqual(['players:id, user_id, status, tournaments(bracket_mode)', 'players:id, user_id, status'])
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('la llave no se pudo poner al día → el retiro queda igual (200)', async () => {
    mockReconciliar.mockResolvedValue({ ok: false, status: 500, error: 'x' })
    expect((await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })).status).toBe(200)
  })
})
