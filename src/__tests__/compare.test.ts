import { describe, it, expect } from 'vitest'
import {
  vsPar,
  parPlayedFromRound,
  type RoundForCompare,
} from '../golf/core/compare'

function makeRound(gross: number, holes?: number, vsParVal?: number): RoundForCompare {
  return { total_gross: gross, holes_played: holes ?? 18, vsPar: vsParVal ?? undefined }
}

describe('vsPar', () => {
  it('uses precomputed vsPar if available', () => {
    expect(vsPar({ total_gross: 90, vsPar: 5 })).toBe(5)
  })

  it('REGRESIÓN: usa par_played si caller lo pasa (ronda parcial, no -71)', () => {
    // Jugador que hizo par en hoyo 1 y no jugó el resto.
    // Sin par_played, el helper asumiría 18 hoyos completos y daría -68 vs par 72.
    // Con par_played=4, debe dar 0 (E).
    expect(vsPar({ total_gross: 4, par_played: 4 })).toBe(0)
    // 13 hoyos par exactos: total 52, par_played 52 → E (no -20 vs 72)
    expect(vsPar({ total_gross: 52, par_played: 52 })).toBe(0)
    // 13 hoyos con 3 birdies sobre par 4 → 49 - 52 = -3 (no -23)
    expect(vsPar({ total_gross: 49, par_played: 52 })).toBe(-3)
  })

  it('par_played tiene prioridad sobre par_total (rondas parciales)', () => {
    // Caller pasa los dos: par_played manda (regla del golf: cuenta el real).
    expect(vsPar({ total_gross: 49, par_played: 52, par_total: 72 })).toBe(-3)
  })

  it('calculates from gross for 18 holes (par 72)', () => {
    expect(vsPar(makeRound(72))).toBe(0)
    expect(vsPar(makeRound(80))).toBe(8)
    expect(vsPar(makeRound(68))).toBe(-4)
  })

  it('calculates from gross for 9 holes (par 36)', () => {
    expect(vsPar(makeRound(36, 9))).toBe(0)
    expect(vsPar(makeRound(40, 9))).toBe(4)
  })

  it('defaults to 18 holes when holes_played is null', () => {
    expect(vsPar({ total_gross: 80, holes_played: null })).toBe(8)
  })
})

// Pares de 18 hoyos (JSONB como lo guarda la BD): 4,5,3,4,5 en los primeros cinco.
const PARES_18: Record<string, number> = Object.fromEntries(
  [4, 5, 3, 4, 5, 4, 3, 4, 4, 4, 5, 3, 4, 5, 4, 3, 4, 4].map((p, i) => [String(i + 1), p]),
)

describe('parPlayedFromRound', () => {
  it('suma SOLO pares de hoyos jugados (no null/0)', () => {
    // Hoyos 1-3 jugados (pares 4,5,3 = 12), hoyos 4-5 sin jugar
    const scores = [4, 5, 3, null, 0]
    expect(parPlayedFromRound(scores, PARES_18)).toBe(12)
  })

  it('REGRESIÓN: ronda parcial 5/18 NO devuelve par 72 completo', () => {
    // Bug del audit: vsPar mostraba -67 en rondas parciales por usar parTotal.
    // Esta funcion debe dar el par REAL de los hoyos jugados, no el total.
    const scores: (number | null)[] = [4, 4, 5, 3, 4, ...Array(13).fill(null)]
    expect(parPlayedFromRound(scores, PARES_18)).toBe(21)
  })

  it('par_per_hole con huecos no valida: undefined (antes rellenaba con par 4)', () => {
    const conHuecos = { ...PARES_18 }
    delete conHuecos['2']
    expect(parPlayedFromRound([4, 5, 3], conHuecos)).toBeUndefined()
    expect(parPlayedFromRound([4, 5, 3], { '1': 4, '3': 3 })).toBeUndefined()
  })

  it('un hoyo jugado fuera de los pares (pares de 9, ronda de 18): undefined', () => {
    const pares9 = Object.fromEntries(Object.entries(PARES_18).slice(0, 9))
    expect(parPlayedFromRound(Array(18).fill(4), pares9)).toBeUndefined()
    expect(parPlayedFromRound(Array(9).fill(4), pares9)).toBe(36)
  })

  it('acepta también el array legacy', () => {
    expect(parPlayedFromRound([4, null, 3], Object.values(PARES_18))).toBe(7)
  })

  it('devuelve undefined si falta scores o par_per_hole', () => {
    expect(parPlayedFromRound(null, { '1': 4 })).toBeUndefined()
    expect(parPlayedFromRound([4], null)).toBeUndefined()
  })
})
