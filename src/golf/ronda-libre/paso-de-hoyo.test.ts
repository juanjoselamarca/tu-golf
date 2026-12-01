import { describe, it, expect } from 'vitest'
import { equiposSinGolpesEnElHoyo, pasoDeHoyoSinValorPorDefecto } from './paso-de-hoyo'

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
