import { describe, it, expect } from 'vitest'
import { CONCEDE } from '@/golf/formats/match-play'
import { darElHoyo, estadoDelHoyoDado, ganoElHoyoPorConcesion } from './hoyo-dado'
import { hoyosQueNoSeRellenan, jugadoresQueSiguienteRellena } from './hoyos-sin-rellenar'

const J = [{ id: 'a' }, { id: 'b' }]

describe('hoyo dado (Regla 3.2b): «Gana el hoyo» en el scorer de grupo', () => {
  it('dar el hoyo a A: B queda con CONCEDE (la misma representación del motor) y A sin golpes', () => {
    const s = darElHoyo(J, { a: { 6: 4 }, b: { 6: 5 } }, 7, 'a')
    expect(s.b[7]).toBe(CONCEDE)
    expect(s.a[7]).toBeUndefined()
    expect(s.a[6]).toBe(4)
    expect(estadoDelHoyoDado(J, s, 7, 'a')).toBe('gano')
    expect(estadoDelHoyoDado(J, s, 7, 'b')).toBe('perdio')
  })
  it('tocar de nuevo al ganador deshace: el hoyo queda vacío para los dos', () => {
    const dado = darElHoyo(J, {}, 7, 'a')
    const deshecho = darElHoyo(J, dado, 7, 'a')
    expect(deshecho.b[7]).toBeUndefined()
    expect(deshecho.a?.[7]).toBeUndefined()
    expect(estadoDelHoyoDado(J, deshecho, 7, 'a')).toBe('libre')
  })
  it('cambiar de ganador: el otro queda con CONCEDE y el primero libre', () => {
    const s = darElHoyo(J, darElHoyo(J, {}, 7, 'a'), 7, 'b')
    expect(s.a[7]).toBe(CONCEDE)
    expect(s.b?.[7]).toBeUndefined()
  })
  it('el ganador con golpes ya anotados: se conservan (el motor no los cuenta en un hoyo dado)', () => {
    const s = darElHoyo(J, { a: { 7: 4 } }, 7, 'a')
    expect(s.a[7]).toBe(4)
    expect(s.b[7]).toBe(CONCEDE)
  })
  it('sin un match de 2 no hay hoyo dado', () => {
    const tres = [...J, { id: 'c' }]
    expect(darElHoyo(tres, {}, 7, 'a')).toEqual({})
    expect(estadoDelHoyoDado(tres, { b: { 7: CONCEDE } }, 7, 'a')).toBe('libre')
  })
  it('los dos con CONCEDE (dos celulares): empate, nadie «ganó»', () => {
    expect(ganoElHoyoPorConcesion(J, { a: { 7: CONCEDE }, b: { 7: CONCEDE } }, 'a', 7)).toBe(false)
  })
})

describe('el hoyo dado está completo: ni «Siguiente» ni el cierre le inventan golpes al ganador', () => {
  const scores = { a: {}, b: { 7: CONCEDE } }
  it('«Siguiente» no rellena al ganador', () => {
    expect(jugadoresQueSiguienteRellena({ formato: 'match_play', jugadores: J, scores, hoyo: 7, ordenHoyos: [7] })).toEqual([])
  })
  it('el cierre no rellena al ganador', () => {
    expect(hoyosQueNoSeRellenan({ matchResult: null, jugadores: J, jugadorId: 'a', ordenHoyos: [6, 7], scores })).toEqual([7])
  })
})

describe('grupoAlDiaEnHoyo: el hoyo dado cuenta como hecho (✓ y hoyo en que se retoma)', () => {
  it('B dio el 7: el 7 está al día aunque A no tenga golpes', async () => {
    const { grupoAlDiaEnHoyo } = await import('./hoyos-sin-rellenar')
    expect(grupoAlDiaEnHoyo({ jugadores: J, scores: { a: {}, b: { 7: CONCEDE } }, hoyo: 7, ordenHoyos: [7] })).toBe(true)
    expect(grupoAlDiaEnHoyo({ jugadores: J, scores: { a: {}, b: { 7: 5 } }, hoyo: 7, ordenHoyos: [7] })).toBe(false)
  })
})
