import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ addToast: mocks.toast }))

import { usePasoDeHoyo, avisoFaltaElHoyo } from './usePasoDeHoyo'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'

const equipo = (id: string, scores: Record<string, number>) => ({ id, nombre: id, scores } as unknown as EquipoDelScorer)
const ORDEN = [1, 2, 3, 4, 5, 6, 7, 8, 9]

type Entrada = Parameters<typeof usePasoDeHoyo>[0]
const base = (over: Partial<Entrada>): Entrada => ({
  esTarjetaDeTorneo: true, activo: true, currentHole: 1, setCurrentHole: vi.fn(), matchResult: null, formato: 'scramble', equipos: [], noConfirmanElHoyo: undefined,
  jugadores: [], scores: {}, retiros: undefined, ordenHoyos: ORDEN, fuera: undefined, ...over,
})

beforeEach(() => { mocks.toast.mockClear() })

describe('usePasoDeHoyo: el hoyo en pantalla parte en el par en todas las tarjetas (inbox 08-dic)', () => {
  it('pareja del Padre-Hijo (torneo) sin golpes en el hoyo: el hook no expone freno para «Siguiente»', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({ equipos: [equipo('A', {})] })))
    // «Siguiente» confirma el par gris en pantalla (`confirmarHoyoEnPantalla`), igual que en ronda libre.
    expect('frenaEnPantalla' in result.current).toBe(false)
    expect('sinValorPorDefecto' in result.current).toBe(false)
    expect(result.current.faltaGolpe('A')).toBe(false)
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it('tarjeta congelada (finalizando) o ronda cerrada: el cierre no frena', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({ activo: false, currentHole: 9, equipos: [equipo('A', {})] })))
    expect(result.current.frenaAlCerrar()).toBe(false)
  })
})

describe('usePasoDeHoyo al cerrar: la tarjeta de torneo no rellena con par los hoyos que nadie confirmó', () => {
  const lleno = (hasta: number, sin: number[] = []) =>
    Object.fromEntries(ORDEN.filter(h => h <= hasta && !sin.includes(h)).map(h => [String(h), 4]))

  it('hoyo saltado atrás: frena, lleva al primer hoyo que falta y lo marca', () => {
    const setCurrentHole = vi.fn()
    const { result, rerender } = renderHook((p: Entrada) => usePasoDeHoyo(p), {
      initialProps: base({ currentHole: 9, setCurrentHole, equipos: [equipo('A', lleno(9, [4, 7]))] }),
    })
    let frena = false
    act(() => { frena = result.current.frenaAlCerrar() })
    expect(frena).toBe(true)
    expect(setCurrentHole).toHaveBeenCalledWith(4)
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: avisoFaltaElHoyo(4) }))
    rerender(base({ currentHole: 4, setCurrentHole, equipos: [equipo('A', lleno(9, [4, 7]))] }))
    expect(result.current.faltaGolpe('A')).toBe(true)
    // La marca se va sola apenas la pareja anota.
    rerender(base({ currentHole: 4, setCurrentHole, equipos: [equipo('A', lleno(9, [7]))] }))
    expect(result.current.faltaGolpe('A')).toBe(false)
  })

  it('hoyo en pantalla sin golpes: NO frena, el cierre lo confirma con el par gris como «Siguiente»', () => {
    const setCurrentHole = vi.fn()
    const { result } = renderHook(() => usePasoDeHoyo(base({ currentHole: 9, setCurrentHole, equipos: [equipo('A', lleno(8))] })))
    let frena = true
    act(() => { frena = result.current.frenaAlCerrar() })
    expect(frena).toBe(false)
    expect(setCurrentHole).not.toHaveBeenCalled()
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it('match individual (Ryder): frena en el hoyo saltado de un jugador', () => {
    const setCurrentHole = vi.fn()
    const { result } = renderHook(() => usePasoDeHoyo(base({
      currentHole: 3, setCurrentHole, formato: 'match_play', jugadores: [{ id: 'j1' }, { id: 'j2' }], scores: { j1: { 1: 4, 2: 5 }, j2: { 1: 4 } },
    })))
    let frena = false
    act(() => { frena = result.current.frenaAlCerrar() })
    expect(frena).toBe(true)
    expect(setCurrentHole).toHaveBeenCalledWith(2)
  })

  it('el equipo de otro celular no frena el cierre de este', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({
      currentHole: 9, equipos: [equipo('A', lleno(9)), equipo('B', {})], noConfirmanElHoyo: [{ id: 'B' }],
    })))
    expect(result.current.frenaAlCerrar()).toBe(false)
  })

  it('tarjeta completa: cierra', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({ currentHole: 9, equipos: [equipo('A', lleno(9))] })))
    expect(result.current.frenaAlCerrar()).toBe(false)
  })

  it('ronda libre: el cierre sigue completando con par (no frena)', () => {
    const { result } = renderHook(() => usePasoDeHoyo(base({ esTarjetaDeTorneo: false, currentHole: 9, equipos: [equipo('A', lleno(9, [4]))] })))
    expect(result.current.frenaAlCerrar()).toBe(false)
  })
})

describe('usePasoDeHoyo, vuelta 2 Fable: el freno usa el mismo predicado que el cierre', () => {
  // Match del Ryder a 9 hoyos, 3&2: decidido en el 7. El 8 y el 9 no se juegan (`afterMatchEnd`).
  const MATCH_3_Y_2 = { holes: ORDEN.map(numero => ({ numero, result: 'won_a', afterMatchEnd: numero > 7 })), isFinished: true } as unknown as import('@/golf/formats/match-play').MatchResult
  const hasta7 = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(h => [h, 4]))
  const match = (over: Partial<Entrada>) => base({
    formato: 'match_play', jugadores: [{ id: 'j1' }, { id: 'j2' }], scores: { j1: hasta7, j2: hasta7 }, matchResult: MATCH_3_Y_2, ...over,
  })

  it('P0: match 3&2 cerrado en el 7, Finalizar parado en el 9 no frena', () => {
    const { result } = renderHook(() => usePasoDeHoyo(match({ currentHole: 9 })))
    let frena = true
    act(() => { frena = result.current.frenaAlCerrar() })
    expect(frena).toBe(false)
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it('P0: el hoyo que el match ya no juega no invita a anotar', () => {
    const { result } = renderHook(() => usePasoDeHoyo(match({ currentHole: 8 })))
    expect(result.current.noSeJuega('j1')).toBe(true)
    const abierto = renderHook(() => usePasoDeHoyo(match({ currentHole: 7, scores: { j1: {}, j2: {} } })))
    expect(abierto.result.current.noSeJuega('j1')).toBe(false)
  })

  it('revisión Fable 02-dic: en ronda libre (no torneo) el hoyo fuera del match tampoco se anota', () => {
    const { result } = renderHook(() => usePasoDeHoyo(match({ esTarjetaDeTorneo: false, currentHole: 8 })))
    expect(result.current.noSeJuega('j1')).toBe(true)
    const dentro = renderHook(() => usePasoDeHoyo(match({ esTarjetaDeTorneo: false, currentHole: 7 })))
    expect(dentro.result.current.noSeJuega('j1')).toBe(false)
  })

  it('al cerrar, los hoyos de atrás se miran con `sinParAutomatico` (el mismo conjunto que el cierre no rellena)', () => {
    const lleno = Object.fromEntries(ORDEN.map(h => [String(h), 4]))
    const sinEl4 = Object.fromEntries(ORDEN.filter(h => h !== 4).map(h => [String(h), 4]))
    // B: sin reclamar. El hoyo en pantalla lo confirma este celular (no está en noConfirmanElHoyo) y lo tiene; el 4
    // vacío no lo rellena el cierre (`sinParAutomatico`), así que tampoco frena.
    const { result } = renderHook(() => usePasoDeHoyo(base({
      currentHole: 9, equipos: [equipo('A', lleno), equipo('B', sinEl4)], noConfirmanElHoyo: [], sinParAutomatico: [{ id: 'B' }],
    })))
    expect(result.current.frenaAlCerrar()).toBe(false)
  })
})
