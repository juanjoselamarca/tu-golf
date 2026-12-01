import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ addToast: mocks.toast }))

import { usePasoDeHoyo, AVISO_FALTAN_GOLPES } from './usePasoDeHoyo'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'

const equipo = (id: string, scores: Record<string, number>) => ({ id, nombre: id, scores } as unknown as EquipoDelScorer)
const ORDEN = [1, 2, 3, 4, 5, 6, 7, 8, 9]

type Entrada = Parameters<typeof usePasoDeHoyo>[0]
const base = (over: Partial<Entrada>): Entrada => ({
  esTarjetaDeTorneo: true, activo: true, currentHole: 1, formato: 'scramble', equipos: [], noConfirmanElHoyo: undefined,
  jugadores: [], scores: {}, retiros: undefined, ordenHoyos: ORDEN, fuera: undefined, ...over,
})

beforeEach(() => { mocks.toast.mockClear() })

describe('usePasoDeHoyo (LB-16): la tarjeta de torneo no inventa golpes', () => {
  it('pareja sin golpes en el hoyo: «Siguiente» frena, avisa y marca la tarjeta', () => {
    const { result } = renderHook((p: Entrada) => usePasoDeHoyo(p), { initialProps: base({ equipos: [equipo('A', {}), equipo('B', { '1': 4 })] }) })
    expect(result.current.sinValorPorDefecto).toBe(true)
    expect(result.current.faltaGolpe('A')).toBe(false)
    let frena = false
    act(() => { frena = result.current.frenaEnPantalla() })
    expect(frena).toBe(true)
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FALTAN_GOLPES }))
    expect(result.current.faltaGolpe('A')).toBe(true)
    expect(result.current.faltaGolpe('B')).toBe(false)
  })

  it('la marca se va sola apenas la pareja anota, y con todo anotado avanza', () => {
    const { result, rerender } = renderHook((p: Entrada) => usePasoDeHoyo(p), { initialProps: base({ equipos: [equipo('A', {})] }) })
    act(() => { result.current.frenaEnPantalla() })
    rerender(base({ equipos: [equipo('A', { '1': 3 })] }))
    expect(result.current.faltaGolpe('A')).toBe(false)
    expect(result.current.frenaEnPantalla()).toBe(false)
  })

  it('el equipo de otro celular no frena a este', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({ equipos: [equipo('A', { '1': 4 }), equipo('B', {})], noConfirmanElHoyo: [{ id: 'B' }] })))
    expect(result.current.frenaEnPantalla()).toBe(false)
  })

  it('match individual (Ryder): frena si un jugador no tiene el hoyo', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({
      formato: 'match_play', jugadores: [{ id: 'j1' }, { id: 'j2' }], scores: { j1: { 1: 4 }, j2: {} },
    })))
    let frena = false
    act(() => { frena = result.current.frenaEnPantalla() })
    expect(frena).toBe(true)
    expect(result.current.faltaGolpe('j2')).toBe(true)
  })

  it('ronda libre: nunca frena (el par gris de siempre)', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({ esTarjetaDeTorneo: false, equipos: [equipo('A', {})] })))
    expect(result.current.sinValorPorDefecto).toBe(false)
    expect(result.current.frenaEnPantalla()).toBe(false)
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it('tarjeta congelada (finalizando) o ronda cerrada: no frena', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({ activo: false, equipos: [equipo('A', {})] })))
    expect(result.current.frenaEnPantalla()).toBe(false)
  })
})
