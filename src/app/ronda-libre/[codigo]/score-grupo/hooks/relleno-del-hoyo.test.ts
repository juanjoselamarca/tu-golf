import { describe, expect, it } from 'vitest'
import { CONCEDE, type MatchResult } from '@/golf/formats/match-play'
import { golpesAlConfirmarElHoyo } from './relleno-del-hoyo'

// Lo que hace `confirmarHoyoEnPantalla` del motor (`useMotorDeTarjeta`) con una tarjeta de individuales.
const JUGADORES = [{ id: 'a' }, { id: 'b' }]
const ORDEN = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const base = { formato: 'match_play', jugadores: JUGADORES, par: 4, ordenHoyos: ORDEN, retiros: null }

/** Match decidido 4&3 en el 6: del 7 en adelante el match ya no se juega. */
const matchDecididoEnEl6 = {
  holes: ORDEN.map(numero => ({ numero, afterMatchEnd: numero >= 7 })),
} as unknown as MatchResult

describe('golpesAlConfirmarElHoyo (confirmar el hoyo en pantalla)', () => {
  it('pone par solo a quien falta en el hoyo', () => {
    const r = golpesAlConfirmarElHoyo({ ...base, scores: { a: { 3: 5 } }, hoyo: 3, matchResult: null })
    expect(r).toEqual({ a: { 3: 5 }, b: { 3: 4 } })
  })

  it('match play: el ganador de un hoyo dado no recibe par (Regla 3.2c)', () => {
    const r = golpesAlConfirmarElHoyo({ ...base, scores: { b: { 2: CONCEDE } }, hoyo: 2, matchResult: null })
    expect(r.a?.[2]).toBeUndefined()
    expect(r.b?.[2]).toBe(CONCEDE)
  })

  it('hoyo tras el cierre del match: no se confirma nada', () => {
    const scores = { a: { 6: 4 }, b: { 6: 5 } }
    const r = golpesAlConfirmarElHoyo({ ...base, scores, hoyo: 7, matchResult: matchDecididoEnEl6 })
    expect(r).toEqual(scores)
  })

  it('no muta los golpes de entrada (el motor compara contra el estado anterior)', () => {
    const scores = { a: { 1: 4 } }
    const r = golpesAlConfirmarElHoyo({ ...base, scores, hoyo: 1, matchResult: null })
    expect(scores).toEqual({ a: { 1: 4 } })
    expect(r).not.toBe(scores)
  })
})
