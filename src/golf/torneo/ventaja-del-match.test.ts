import { describe, expect, it } from 'vitest'
import { calcularMatchPlay } from '@/golf/formats/match-play'
import { matchConGolpes, textoDeLaVentaja, ventajaDelMatch } from './ventaja-del-match'

describe('ventajaDelMatch', () => {
  it('recibe el de mayor HCP de juego, la diferencia completa (6.2a)', () => {
    expect(ventajaDelMatch(2, 8)).toEqual({ recibe: 'b', golpes: 6 })
    expect(ventajaDelMatch(11, 4)).toEqual({ recibe: 'a', golpes: 7 })
  })
  it('HCP iguales: nadie recibe', () => {
    expect(ventajaDelMatch(6, 6)).toEqual({ recibe: null, golpes: 0 })
  })
  it('plus: la diferencia cuenta desde el plus (+2 contra 3 = 5 golpes)', () => {
    expect(ventajaDelMatch(-2, 3)).toEqual({ recibe: 'b', golpes: 5 })
  })
  it('sin HCP de alguno: null, nunca 0 golpes inventados', () => {
    expect(ventajaDelMatch(null, 8)).toBeNull()
    expect(ventajaDelMatch(5, Number.NaN)).toBeNull()
  })
  it('los golpes son los mismos que reparte el motor del match en 9 hoyos', () => {
    const hoyos = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
    const scores: Record<string, number> = Object.fromEntries(hoyos.map((h) => [String(h.numero), 4]))
    const r = calcularMatchPlay(scores, scores, hoyos, { courseHandicapA: 3, courseHandicapB: 7, totalHoles: 9 })
    const recibidos = r.holes.reduce((n, h) => n + h.strokesB, 0)
    expect(recibidos).toBe(ventajaDelMatch(3, 7)!.golpes)
  })
})

describe('textoDeLaVentaja', () => {
  it('desde cada lado; singular con 1', () => {
    const v = ventajaDelMatch(4, 7)
    expect(textoDeLaVentaja(v, 'b')).toBe('Recibe 3 golpes')
    expect(textoDeLaVentaja(v, 'a')).toBe('Da 3 golpes')
    expect(textoDeLaVentaja(ventajaDelMatch(4, 5), 'a')).toBe('Da 1 golpe')
  })
  it('iguales o sin dato: nada', () => {
    expect(textoDeLaVentaja(ventajaDelMatch(4, 4), 'a')).toBeNull()
    expect(textoDeLaVentaja(null, 'a')).toBeNull()
  })
})

describe('matchConGolpes', () => {
  it('solo match play neto (en gross nadie recibe golpes; en stroke play no hay rival)', () => {
    expect(matchConGolpes({ format: 'match_play', modo_juego: 'neto' })).toBe(true)
    expect(matchConGolpes({ format: 'match_play', modo_juego: 'gross' })).toBe(false)
    expect(matchConGolpes({ format: 'match_play', modo_juego: null })).toBe(false)
    expect(matchConGolpes({ format: 'stroke_play', modo_juego: 'neto' })).toBe(false)
  })
})
