// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// «Cerrar torneo» se revisa cada 30 s en juego (`useRefrescoDelCierre`): una lectura fallida no apaga el botón ya
// visible y una respuesta vieja no pisa una nueva (revisión Fable, LB Open 02-dic).

const ultimaRondaCerrada = vi.fn<() => Promise<boolean | null>>()
vi.mock('@/lib/data/tournaments/ultima-ronda-cerrada', () => ({ ultimaRondaCerrada: () => ultimaRondaCerrada() }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useConfirmModal', () => ({
  useConfirmModal: () => ({ confirm: vi.fn(), modalProps: {} }),
}))

import { useTournamentLifecycle } from './useTournamentLifecycle'

type Args = Parameters<typeof useTournamentLifecycle>[0]
const args = {
  tournament: { id: 't1', slug: 'ryder', status: 'in_progress' },
  tournamentStatus: 'in_progress', players: [], groups: [], gruposCargados: false, setTournamentStatus: vi.fn(),
} as unknown as Args

beforeEach(() => { ultimaRondaCerrada.mockReset() })

describe('useTournamentLifecycle — gate de «Cerrar torneo»', () => {
  it('una lectura fallida (null) no apaga el botón ya visible', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(args))
    ultimaRondaCerrada.mockResolvedValueOnce(true)
    await act(async () => { await result.current.checkAllRoundsClosed() })
    expect(result.current.allRoundsClosed).toBe(true)
    ultimaRondaCerrada.mockResolvedValueOnce(null)
    await act(async () => { await result.current.checkAllRoundsClosed() })
    expect(result.current.allRoundsClosed).toBe(true)
  })

  it('una respuesta vieja que llega después de una nueva se descarta', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(args))
    let soltarVieja!: (v: boolean) => void
    ultimaRondaCerrada.mockImplementationOnce(() => new Promise<boolean>((r) => { soltarVieja = r }))
    ultimaRondaCerrada.mockResolvedValueOnce(true)
    let vieja!: Promise<void>
    await act(async () => {
      vieja = result.current.checkAllRoundsClosed()
      await result.current.checkAllRoundsClosed()
    })
    expect(result.current.allRoundsClosed).toBe(true)
    await act(async () => { soltarVieja(false); await vieja })
    expect(result.current.allRoundsClosed).toBe(true)
  })
})
