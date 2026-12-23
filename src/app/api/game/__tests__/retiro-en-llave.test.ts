// El retiro (WD/DQ) en un torneo con llave de match play adjudica el match en la misma acción (reconcilia la llave);
// sin llave, ni una consulta más. Plan de llaves §5 («Decidir»).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/data/tournaments/anotador-del-inscrito', () => ({ anotaLasTarjetasDeLosInscritos: vi.fn(async () => true) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const mockReconciliar = vi.fn()
vi.mock('@/lib/data/tournaments/llave-reconciliar', async (importOriginal) => ({
  rpcDeLaLlave: (await importOriginal<typeof import('@/lib/data/tournaments/llave-reconciliar')>()).rpcDeLaLlave,
  reconciliarLaLlave: (...a: unknown[]) => mockReconciliar(...a),
}))
const mockDeshacerPorRetiro = vi.fn()
vi.mock('@/lib/data/tournaments/llave-decidir', () => ({
  AVISO_RETIRO_EN_LA_LLAVE: 'aviso-llave',
  deshacerAdjudicacionesPorRetiro: (...a: unknown[]) => mockDeshacerPorRetiro(...a),
}))

const mockLeerCruces = vi.fn()
vi.mock('@/lib/data/tournaments/llave', () => ({ leerCrucesDeLaLlave: (...a: unknown[]) => mockLeerCruces(...a) }))

vi.mock('@/lib/data/tournaments/tope-del-equipo-al-volver', () => ({ leerTopeDelEquipoAlVolver: vi.fn(async () => null) }))

import { disqualifyPlayer, reinstatePlayer, withdrawPlayer } from '../player-status-actions'
import type { TournamentAccess } from '@/lib/data/tournaments/access'

let bracketMode: string | null
let sinColumna: boolean
let lecturas: string[]
/** Orden de lo que pasa en el deshacer: la RPC `deshacer_retiro` y después lo de la llave. */
let orden: string[]
let errorDeLaRpc: { code: string; message: string; hint?: string } | null
function svcFalso() {
  return {
    rpc: vi.fn(async (nombre: string) => {
      orden.push(nombre)
      return { data: errorDeLaRpc ? null : 1, error: errorDeLaRpc }
    }),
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
  orden = []
  errorDeLaRpc = null
  mockReconciliar.mockReset().mockResolvedValue({ ok: true })
  mockLeerCruces.mockReset().mockResolvedValue([])
  mockDeshacerPorRetiro.mockReset().mockImplementation(async () => {
    orden.push('deshacerAdjudicacionesPorRetiro')
    return { deshechas: 0, alComite: 0 }
  })
})

describe('retiro con llave de match play', () => {
  it('WD con el torneo en juego → reconcilia la llave (adjudica) antes de responder', async () => {
    const res = await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(mockReconciliar).toHaveBeenCalledWith(expect.anything(), 'T1')
  })

  it('WD: la respuesta dice qué hizo en la llave, leído DESPUÉS de reconciliar (el toast del panel)', async () => {
    mockLeerCruces.mockImplementation(async () => {
      expect(mockReconciliar).toHaveBeenCalled()
      return [{ ronda: 1, posicion: 0, a: 'p1', b: 'p2', ganador: 'p2', decision: 'walkover' }]
    })
    const res = await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(await res.json()).toEqual({ success: true, status: 'withdrawn', llave: { efecto: 'adjudicado', rival: 'p2', decision: 'walkover' } })
  })

  it('WD de quien espera rival → llave «espera_rival»; con los dos fuera → «al_comite»', async () => {
    mockLeerCruces.mockResolvedValueOnce([{ ronda: 1, a: 'p1', b: null, ganador: 'p1', decision: 'bye' }, { ronda: 2, a: 'p1', b: null, ganador: null, decision: null }])
    expect((await (await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })).json()).llave).toEqual({ efecto: 'espera_rival' })
    mockLeerCruces.mockResolvedValueOnce([{ ronda: 1, a: 'p1', b: 'p2', ganador: null, decision: null }])
    expect((await (await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })).json()).llave).toEqual({ efecto: 'al_comite' })
  })

  it('WD: si la lectura de la llave falla, el retiro responde 200 sin `llave` (el toast de siempre)', async () => {
    mockLeerCruces.mockRejectedValue(new Error('caída'))
    const res = await withdrawPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, status: 'withdrawn' })
  })

  it('DQ también adjudica', async () => {
    await disqualifyPlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(mockReconciliar).toHaveBeenCalledTimes(1)
  })

  it('deshacer el WD: primero la RPC deshacer_retiro, DESPUÉS deshace la adjudicación automática y pone al día la llave', async () => {
    mockDeshacerPorRetiro.mockImplementation(async () => {
      orden.push('deshacerAdjudicacionesPorRetiro')
      return { deshechas: 1, alComite: 0 }
    })
    const res = await reinstatePlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, status: 'approved' })
    expect(orden).toEqual(['deshacer_retiro', 'deshacerAdjudicacionesPorRetiro'])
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

  it('deshacer el WD sin llave → solo la RPC, la respuesta de siempre', async () => {
    bracketMode = null
    const res = await reinstatePlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(await res.json()).toEqual({ success: true, status: 'approved' })
    expect(orden).toEqual(['deshacer_retiro'])
    expect(mockDeshacerPorRetiro).not.toHaveBeenCalled()
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('la RPC deshacer_retiro rechaza (P0003) → 409 y la llave no se toca', async () => {
    errorDeLaRpc = { code: 'P0003', message: 'x', hint: 'sin_tarjeta' }
    const res = await reinstatePlayer(svcFalso(), 'org', 'T1', org, 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(409)
    expect(mockDeshacerPorRetiro).not.toHaveBeenCalled()
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('torneo sin empezar → deshacer el WD no mira la llave', async () => {
    await reinstatePlayer(svcFalso(), 'org', 'T1', org, 'open', { player_id: 'p1' })
    expect(orden).toEqual(['deshacer_retiro'])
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
    expect(mockLeerCruces).not.toHaveBeenCalled()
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
