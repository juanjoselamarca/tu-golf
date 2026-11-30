/**
 * Golpes de match play en un match de 9 hoyos, con el SI REAL de Los Leones 1–9
 * (course_holes b1b6ba60…, leído de prod el 29-nov-2026). SI crudo del catálogo:
 * 1:13 2:7 3:15 4:1 5:11 6:17 7:3 8:9 9:5 → ranking dentro del nueve: 4, 7, 9, 2, 8, 5, 1, 3, 6.
 * (La auditoría del LB Open anotaba "…8, 1, 5…": con el catálogo el 5 (SI 11) va antes que el 1
 * (SI 13). Si la tarjeta física dice otra cosa, el que se corrige es el catálogo, no este test.)
 *
 * En 9 hoyos la diferencia es de course handicaps de 9 hoyos y se reparte sobre 9 hoyos
 * (WHS 6.1 / Apéndice C): una diferencia de 10 da un golpe por hoyo y un segundo en el
 * hoyo de SI 1 del nueve. Antes `calcularMatchPlay` repartía sobre 18 y el décimo golpe
 * se perdía.
 */
import { describe, it, expect } from 'vitest'
import { calcularMatchPlay } from '@/golf/formats/match-play'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'

export const LEONES_1_9 = [
  { numero: 1, par: 4, stroke_index: 13 },
  { numero: 2, par: 4, stroke_index: 7 },
  { numero: 3, par: 3, stroke_index: 15 },
  { numero: 4, par: 5, stroke_index: 1 },
  { numero: 5, par: 4, stroke_index: 11 },
  { numero: 6, par: 3, stroke_index: 17 },
  { numero: 7, par: 4, stroke_index: 3 },
  { numero: 8, par: 4, stroke_index: 9 },
  { numero: 9, par: 5, stroke_index: 5 },
]

function golpesDeB(diferencia: number): Record<number, number> {
  const r = calcularMatchPlay({}, {}, LEONES_1_9, {
    courseHandicapA: 0, courseHandicapB: diferencia, totalHoles: 9, modo: 'neto',
  })
  return Object.fromEntries(r.holes.map(h => [h.numero, h.strokesB]))
}

describe('match play 9 hoyos — golpes con el SI real de Los Leones 1–9', () => {
  it('el ranking de SI dentro del nueve es 4, 7, 9, 2, 8, 5, 1, 3, 6', () => {
    const si = normalizedStrokeIndexByHole(LEONES_1_9, 9)
    const ranking = Object.entries(si).sort((a, b) => a[1] - b[1]).map(([n]) => Number(n))
    expect(ranking).toEqual([4, 7, 9, 2, 8, 5, 1, 3, 6])
  })

  it('diferencia 3 → golpes en los hoyos 4, 7 y 9', () => {
    const g = golpesDeB(3)
    expect(Object.keys(g).filter(n => g[Number(n)] === 1).map(Number).sort((a, b) => a - b)).toEqual([4, 7, 9])
    expect(Object.values(g).reduce((s, v) => s + v, 0)).toBe(3)
  })

  it('diferencia 9 → un golpe en cada hoyo', () => {
    expect(Object.values(golpesDeB(9))).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1])
  })

  it('diferencia 10 → uno por hoyo y un segundo en el 4', () => {
    const g = golpesDeB(10)
    expect(g).toEqual({ 1: 1, 2: 1, 3: 1, 4: 2, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1 })
  })

  it('diferencia 12 → segundos en 4, 7 y 9 (total 12)', () => {
    const g = golpesDeB(12)
    expect([g[4], g[7], g[9], g[2]]).toEqual([2, 2, 2, 1])
    expect(Object.values(g).reduce((s, v) => s + v, 0)).toBe(12)
  })

  it('el golpe extra decide el hoyo: B hace 6 en el par 5 del 4 contra 5 de A con diferencia 10 → gana B (neto 4)', () => {
    const r = calcularMatchPlay({ 4: 5 }, { 4: 6 }, LEONES_1_9, {
      courseHandicapA: 0, courseHandicapB: 10, totalHoles: 9, modo: 'neto', hoyos: [4],
    })
    expect(r.holes[0].netoB).toBe(4)
    expect(r.holes[0].result).toBe('won_b')
  })

  it('18 hoyos sin cambio: diferencia 10 → un golpe en los 10 hoyos de SI más bajo', () => {
    const holes18 = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
    const r = calcularMatchPlay({}, {}, holes18, { courseHandicapA: 0, courseHandicapB: 10, totalHoles: 18 })
    expect(r.holes.map(h => h.strokesB)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0])
  })
})
