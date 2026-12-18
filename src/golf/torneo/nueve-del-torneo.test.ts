import { describe, expect, it } from 'vitest'
import { nueveQueSeJuega, rotuloDelNueve } from './nueve-del-torneo'

describe('nueveQueSeJuega / rotuloDelNueve', () => {
  it('18 hoyos: no hay nueve que nombrar', () => {
    expect(nueveQueSeJuega({ hole_count: 18, hoyo_inicio: 1, formato_juego: 'stroke_play' })).toBeNull()
    expect(rotuloDelNueve({ hole_count: 18, hoyo_inicio: 10, formato_juego: 'stroke_play' })).toBeNull()
  })
  it('9 hoyos desde el 1: Front 9', () => {
    expect(rotuloDelNueve({ hole_count: 9, hoyo_inicio: 1, formato_juego: 'match_play' })).toBe('Front 9')
  })
  it('9 hoyos desde el 10: Back 9', () => {
    expect(rotuloDelNueve({ hole_count: 9, hoyo_inicio: 10, formato_juego: 'scramble' })).toBe('Back 9')
  })
  it('sin hoyo de inicio cae en el que juega el motor (Front 9)', () => {
    expect(rotuloDelNueve({ hole_count: 9, hoyo_inicio: null, formato_juego: 'stroke_play' })).toBe('Front 9')
  })
  it('sin cantidad de hoyos: null (no se inventa)', () => {
    expect(rotuloDelNueve({ hole_count: null, hoyo_inicio: 1, formato_juego: 'stroke_play' })).toBeNull()
  })
})
