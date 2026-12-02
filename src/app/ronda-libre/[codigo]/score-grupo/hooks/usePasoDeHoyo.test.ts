import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ addToast: mocks.toast }))

import { usePasoDeHoyo, AVISO_FALTAN_GOLPES, avisoFaltaElHoyo } from './usePasoDeHoyo'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'

const equipo = (id: string, scores: Record<string, number>) => ({ id, nombre: id, scores } as unknown as EquipoDelScorer)
const ORDEN = [1, 2, 3, 4, 5, 6, 7, 8, 9]

type Entrada = Parameters<typeof usePasoDeHoyo>[0]
const base = (over: Partial<Entrada>): Entrada => ({
  esTarjetaDeTorneo: true, activo: true, currentHole: 1, setCurrentHole: vi.fn(), matchResult: null, formato: 'scramble', equipos: [], noConfirmanElHoyo: undefined,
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

describe('usePasoDeHoyo al cerrar: la tarjeta de torneo no se finaliza con hoyos vacíos', () => {
  const lleno = (hasta: number, sin: number[] = []) =>
    Object.fromEntries(ORDEN.filter(h => h <= hasta && !sin.includes(h)).map(h => [String(h), 4]))

  it('hoyo vacío atrás: frena, lleva al primer hoyo que falta y lo marca', () => {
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
  })

  it('hoyo en pantalla vacío: frena ahí sin moverse', () => {
    const setCurrentHole = vi.fn()
    const { result } = renderHook(() => usePasoDeHoyo(base({ currentHole: 9, setCurrentHole, equipos: [equipo('A', lleno(8))] })))
    let frena = false
    act(() => { frena = result.current.frenaAlCerrar() })
    expect(frena).toBe(true)
    expect(setCurrentHole).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FALTAN_GOLPES }))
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

  it('P0: «Siguiente» en el 8 (después del cierre del match) no frena ni marca', () => {
    const { result } = renderHook(() => usePasoDeHoyo(match({ currentHole: 8 })))
    let frena = true
    act(() => { frena = result.current.frenaEnPantalla() })
    expect(frena).toBe(false)
    expect(result.current.faltaGolpe('j1')).toBe(false)
  })

  it('P0: el hoyo que el match ya no juega no invita a anotar', () => {
    const { result } = renderHook(() => usePasoDeHoyo(match({ currentHole: 8 })))
    expect(result.current.noSeJuega('j1')).toBe(true)
    const abierto = renderHook(() => usePasoDeHoyo(match({ currentHole: 7, scores: { j1: {}, j2: {} } })))
    expect(abierto.result.current.noSeJuega('j1')).toBe(false)
  })

  it('revisión Fable 02-dic: en ronda libre (no torneo) el hoyo fuera del match tampoco se anota', () => {
    const { result } = renderHook(() => usePasoDeHoyo(match({ esTarjetaDeTorneo: false, currentHole: 8 })))
    expect(result.current.sinValorPorDefecto).toBe(false)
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
