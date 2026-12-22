import { describe, it, expect } from 'vitest'
import { formatoDeLaTarjetaDelGrupo, parDelMatch } from './formato-tarjeta-de-grupo'

describe('parDelMatch — fuente única de «los dos del match» (Fable #950 P2-f)', () => {
  it('exactamente 2 filas → el par, en orden (un WD sigue en el par: retirarse concede el match)', () => {
    expect(parDelMatch([{ id: 'a' }, { id: 'b' }])).toEqual([{ id: 'a' }, { id: 'b' }])
  })
  it.each([0, 1, 3])('%i filas → null (no hay match)', (n) => {
    expect(parDelMatch(Array.from({ length: n }, (_, i) => ({ id: String(i) })))).toBeNull()
  })
})

describe('formatoDeLaTarjetaDelGrupo', () => {
  it('match play de a dos: la tarjeta es match play', () => {
    expect(formatoDeLaTarjetaDelGrupo('match_play', 2)).toBe('match_play')
  })
  it.each([1, 3, 4])('match play con %i jugadores: tarjeta stroke play plana', (n) => {
    expect(formatoDeLaTarjetaDelGrupo('match_play', n)).toBe('stroke_play')
  })
  it.each(['stroke_play', 'stableford', 'scramble', 'best_ball', 'foursome'])('%s pasa tal cual', (f) => {
    expect(formatoDeLaTarjetaDelGrupo(f, 4)).toBe(f)
  })
})
