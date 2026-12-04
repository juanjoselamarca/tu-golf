import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({ loadTorneoEnVivo: mocks.load, loadTorneoNeto: vi.fn() }))

import { useTablaDelTorneoEnVivo } from './useTablaDelTorneoEnVivo'
import { INTERVALO_TORNEO_S } from '@/app/torneo/[slug]/en-vivo/use-live-scores'

const resp = (nombre: string, armadoEn?: number) => ({
  status: 'ok', edadSegundos: 0,
  data: { tournament: { id: 't', hole_count: 9 }, players: [], teams: [{ id: nombre, name: nombre }], categories: [], groups: [], ...(armadoEn ? { armadoEn } : {}) },
})
const avanzar = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const equipo = (t: ReturnType<typeof useTablaDelTorneoEnVivo>) => (t.estado === 'ok' ? t.teams[0]?.name : null)

describe('useTablaDelTorneoEnVivo: la tabla del scorer nunca retrocede (Fable LB-I, punto 4)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  })
  afterEach(() => { vi.useRealTimers(); mocks.load.mockReset() })

  it('un armado más viejo que el mostrado se descarta; uno más nuevo o sin armadoEn se aplica', async () => {
    mocks.load.mockResolvedValueOnce(resp('nuevo', 6_000))
    const { result } = renderHook(() => useTablaDelTorneoEnVivo('lb', true))
    await avanzar(0)
    expect(equipo(result.current)).toBe('nuevo')
    mocks.load.mockResolvedValueOnce(resp('viejo', 5_000))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(equipo(result.current)).toBe('nuevo')
    mocks.load.mockResolvedValueOnce(resp('mas-nuevo', 7_000))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(equipo(result.current)).toBe('mas-nuevo')
    mocks.load.mockResolvedValueOnce(resp('sin-campo'))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(equipo(result.current)).toBe('sin-campo')
  })

  it('trae el marcador de la copa; una respuesta degradada sin copa conserva el último', async () => {
    const copa = { lados: { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } } }
    mocks.load.mockResolvedValueOnce({ ...resp('e'), data: { ...resp('e').data, copa } })
    const { result } = renderHook(() => useTablaDelTorneoEnVivo('lb', true))
    await avanzar(0)
    expect(result.current.estado === 'ok' && result.current.copa).toEqual(copa)
    mocks.load.mockResolvedValueOnce({ ...resp('e'), data: { ...resp('e').data, equiposNoDisponibles: true } })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.estado === 'ok' && result.current.copa).toEqual(copa)
    mocks.load.mockResolvedValueOnce(resp('sin-copa'))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.estado === 'ok' && result.current.copa).toBeUndefined()
  })
})
