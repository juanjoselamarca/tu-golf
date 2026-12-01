import { describe, it, expect } from 'vitest'
import { equiposSinGolpesEnElHoyo, pasoDeHoyoSinValorPorDefecto, primerHoyoQueElCierreRellenaria, tarjetasQueFaltanEnElHoyo } from './paso-de-hoyo'
import type { MatchResult } from '@/golf/formats/match-play'

describe('pasoDeHoyoSinValorPorDefecto (LB-16)', () => {
  it('solo en la tarjeta de un torneo', () => {
    expect(pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo: false, formato: 'scramble' })).toBe(false)
    expect(pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo: true, formato: 'scramble' })).toBe(true)
  })
  it('en torneo: bola compartida e individuales sí; mejor bola todavía no (su tarjeta muestra el par gris)', () => {
    expect(pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo: true, formato: 'foursome' })).toBe(true)
    expect(pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo: true, formato: 'match_play' })).toBe(true)
    expect(pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo: true, formato: 'stroke_play' })).toBe(true)
    expect(pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo: true, formato: 'best_ball' })).toBe(false)
  })
})

describe('equiposSinGolpesEnElHoyo', () => {
  const eq = (id: string, scores: Record<string, number>) => ({ id, scores })
  it('los que confirman el hoyo y no lo tienen; nunca los de otro celular', () => {
    const equipos = [eq('a', { '1': 4 }), eq('b', {}), eq('c', {}), eq('d', { '2': 5 })]
    expect(equiposSinGolpesEnElHoyo(equipos, 1, new Set(['c'])).map(e => e.id)).toEqual(['b', 'd'])
  })
  it('un hoyo con golpes no falta aunque sea el 10 (salida por el 10)', () => {
    expect(equiposSinGolpesEnElHoyo([eq('a', { '10': 3 })], 10, new Set())).toEqual([])
  })
})

describe('primerHoyoQueElCierreRellenaria: el cierre de un torneo no inventa golpes', () => {
  const ORDEN = [10, 11, 12, 13, 14, 15, 16, 17, 18]
  const base = {
    ordenHoyos: ORDEN, equipos: [], noConfirman: new Set<string>(), jugadores: [], scores: {}, matchResult: null,
    retiros: undefined, fuera: undefined, hoyoEnPantalla: 18,
  }

  it('pareja del Padre-Hijo con el 12 vacío: frena en el 12 (el primero, en orden de juego)', () => {
    const scores = Object.fromEntries(ORDEN.filter(h => h !== 12 && h !== 15).map(h => [String(h), 4]))
    expect(primerHoyoQueElCierreRellenaria({ ...base, formato: 'scramble', equipos: [{ id: 'A', scores }] }))
      .toEqual({ hoyo: 12, faltan: ['A'] })
  })

  it('pareja completa: se puede cerrar', () => {
    const scores = Object.fromEntries(ORDEN.map(h => [String(h), 4]))
    expect(primerHoyoQueElCierreRellenaria({ ...base, formato: 'scramble', equipos: [{ id: 'A', scores }] })).toBeNull()
  })

  it('el equipo de otro celular no frena el cierre de este', () => {
    expect(primerHoyoQueElCierreRellenaria({ ...base, formato: 'scramble', equipos: [{ id: 'B', scores: {} }], noConfirman: new Set(['B']) })).toBeNull()
  })

  it('match del Ryder: frena en el hoyo vacío de un jugador', () => {
    const lleno = Object.fromEntries([1, 2, 3].map(h => [h, 4]))
    expect(primerHoyoQueElCierreRellenaria({
      ...base, formato: 'match_play', ordenHoyos: [1, 2, 3], hoyoEnPantalla: 3,
      jugadores: [{ id: 'j1' }, { id: 'j2' }], scores: { j1: lleno, j2: { 1: 5, 3: 4 } },
    })).toEqual({ hoyo: 2, faltan: ['j2'] })
  })

  it('match decidido antes (2&1): los hoyos que ya no se jugaron no frenan', () => {
    const matchResult = { holes: [1, 2, 3].map(numero => ({ numero, result: 'halved', afterMatchEnd: numero === 3 })) } as unknown as MatchResult
    expect(primerHoyoQueElCierreRellenaria({
      ...base, formato: 'match_play', ordenHoyos: [1, 2, 3], hoyoEnPantalla: 2, matchResult,
      jugadores: [{ id: 'j1' }, { id: 'j2' }], scores: { j1: { 1: 4, 2: 4 }, j2: { 1: 5, 2: 4 } },
    })).toBeNull()
  })
})

describe('tarjetasQueFaltanEnElHoyo: una sola regla para «Siguiente», el cierre y la marca (vuelta 2 Fable)', () => {
  const ORDEN9 = [1, 2, 3, 4, 5, 6, 7, 8, 9]
  const MATCH_3_Y_2 = { holes: ORDEN9.map(numero => ({ numero, result: 'won_a', afterMatchEnd: numero > 7 })) } as unknown as MatchResult
  const base = {
    formato: 'match_play', ordenHoyos: ORDEN9, equipos: [], noConfirman: new Set<string>(),
    jugadores: [{ id: 'j1' }, { id: 'j2' }], scores: {}, matchResult: MATCH_3_Y_2, retiros: undefined, fuera: undefined, hoyoEnPantalla: 9,
  }
  it('match 3&2: el 8 y el 9 no esperan golpes', () => {
    expect(tarjetasQueFaltanEnElHoyo({ ...base, hoyo: 8 })).toEqual([])
    expect(tarjetasQueFaltanEnElHoyo({ ...base, hoyo: 9 })).toEqual([])
  })
  it('hoyo del match sin golpes: faltan los dos', () => {
    expect(tarjetasQueFaltanEnElHoyo({ ...base, hoyo: 7 })).toEqual(['j1', 'j2'])
  })
})
