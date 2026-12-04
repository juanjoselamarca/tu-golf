import { describe, expect, it } from 'vitest'
import { abreLaPantallaDeLaSalida, formatoConPantallaDeSalida, tipoDeSalidaDeLaTarjeta } from './pantalla-de-la-salida'

const COPA = { slug: 'lb', grupoId: 'g3', formato: 'match_play' }

describe('pantalla de la salida (fuente única: scorer y portada del evento)', () => {
  it('match play de una copa: copa; match play suelto o sin grupo: ninguna', () => {
    expect(tipoDeSalidaDeLaTarjeta('match_play', COPA)).toBe('copa')
    expect(tipoDeSalidaDeLaTarjeta('match_play', { slug: 'lb' })).toBeNull()
    expect(tipoDeSalidaDeLaTarjeta('match_play', null)).toBeNull()
  })
  it('scramble o foursome de un torneo: parejas; de una ronda libre suelta: ninguna', () => {
    expect(tipoDeSalidaDeLaTarjeta('scramble', { slug: 'ph', grupoId: 'g1', formato: 'scramble' })).toBe('parejas')
    expect(tipoDeSalidaDeLaTarjeta('foursome', { slug: 'ph' })).toBe('parejas')
    expect(tipoDeSalidaDeLaTarjeta('scramble', null)).toBeNull()
    expect(tipoDeSalidaDeLaTarjeta('scramble', undefined)).toBeNull()
  })
  it('stroke play y best ball: nunca (cada tarjeta en su scorer)', () => {
    expect(tipoDeSalidaDeLaTarjeta('stroke_play', { slug: 't' })).toBeNull()
    expect(tipoDeSalidaDeLaTarjeta('best_ball', { slug: 't' })).toBeNull()
    expect(formatoConPantallaDeSalida('stroke_play')).toBe(false)
    expect(formatoConPantallaDeSalida('scramble')).toBe(true)
    expect(formatoConPantallaDeSalida('match_play')).toBe(true)
  })
  it('la copa abre desde una tarjeta; las parejas desde dos (una pareja sola: el scorer de siempre)', () => {
    expect(abreLaPantallaDeLaSalida('copa', 1)).toBe(true)
    expect(abreLaPantallaDeLaSalida('parejas', 1)).toBe(false)
    expect(abreLaPantallaDeLaSalida('parejas', 2)).toBe(true)
    expect(abreLaPantallaDeLaSalida(null, 3)).toBe(false)
  })
})
