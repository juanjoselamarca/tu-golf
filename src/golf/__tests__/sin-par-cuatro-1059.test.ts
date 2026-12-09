/**
 * Regresión #1059 — ningún lugar que muestra datos al jugador supone par 4 cuando no se
 * conoce el par del hoyo, y una ronda de 9 desde el 10 se alinea por número real de hoyo.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { esParDeHoyo, paresValidosDelImport, parPerHoleArray } from '@/golf/core/holes'
import { hoyosConGolpes, numerosDeLasPosiciones, tieneGolpes } from '@/golf/core/hoyos-jugados'
import { parsPorPosicion } from '@/golf/coach/hole-pars'
import { paresParaElCoach, resumenHoyoAHoyo } from '@/golf/coach/context'
import { buildContextString, type TaigerContext } from '@/golf/coach/prompts'
import { tarjetaDelImport } from '@/lib/import-round'
import { tarjetaDelHistorial } from '@/app/perfil/historial/lib/helpers'

// Los Leones (par 71): ida 4,4,3,5,4,4,3,4,5 · vuelta 4,3,4,4,5,3,4,4,4 (distribución distinta a propósito).
const IDA = [4, 4, 3, 5, 4, 4, 3, 4, 5]
const VUELTA = [4, 3, 4, 4, 5, 3, 4, 4, 4]
const CATALOGO: Record<number, number> = Object.fromEntries([...IDA, ...VUELTA].map((p, i) => [i + 1, p]))
const VUELTA_NUMEROS = [10, 11, 12, 13, 14, 15, 16, 17, 18]

describe('#1059 predicados canónicos', () => {
  it('tieneGolpes: 0 y null son hoyos sin jugar', () => {
    expect(tieneGolpes(0)).toBe(false)
    expect(tieneGolpes(null)).toBe(false)
    expect(tieneGolpes(undefined)).toBe(false)
    expect(tieneGolpes(Number.NaN)).toBe(false)
    expect(tieneGolpes(1)).toBe(true)
    expect(hoyosConGolpes([4, 0, null, 5])).toEqual([1, 4])
  })

  it('numerosDeLasPosiciones: metadata.hoyos sólo si calza con el largo', () => {
    expect(numerosDeLasPosiciones(9, VUELTA_NUMEROS)).toEqual(VUELTA_NUMEROS)
    expect(numerosDeLasPosiciones(9, [10, 11])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(numerosDeLasPosiciones(3, null)).toEqual([1, 2, 3])
  })

  it('esParDeHoyo: entero 3..6, el mismo criterio que parPerHoleArray', () => {
    expect([2, 3, 6, 7, 4.5, '4', null].map(esParDeHoyo)).toEqual([false, true, true, false, false, false, false])
    expect(parPerHoleArray([4, 4, 3, 5, 4, 4, 3, 4, 4.5])).toBeNull()
  })
})

describe('#1059 parsPorPosicion (fuente única del par por posición)', () => {
  it('sin tarjeta ni catálogo: null en cada hoyo, nunca par 4', () => {
    expect(parsPorPosicion(null, null, null, 9)).toEqual(Array(9).fill(null))
  })

  it('ronda de 9 desde el 10 sin par propio: toma el catálogo del 10..18, no el del 1..9', () => {
    expect(parsPorPosicion(null, CATALOGO, VUELTA_NUMEROS, 9)).toEqual(VUELTA)
  })

  it('ronda de 9 desde el 10 con par de 18 claves por número: se lee por número real', () => {
    const par18 = Object.fromEntries([...IDA, ...VUELTA].map((p, i) => [String(i + 1), p]))
    expect(parsPorPosicion(par18, null, VUELTA_NUMEROS, 9)).toEqual(VUELTA)
  })

  it('ronda de 9 desde el 1 con par de 18 claves (las 92 filas Garmin/manual de prod): posicional', () => {
    const par18 = Object.fromEntries([...IDA, ...VUELTA].map((p, i) => [String(i + 1), p]))
    expect(parsPorPosicion(par18, null, null, 9)).toEqual(IDA)
  })

  it('par de la tarjeta inválido (2, 7) cae al catálogo; sin catálogo queda null', () => {
    const propio = { '1': 2, '2': 7, '3': 3 }
    expect(parsPorPosicion(propio, CATALOGO, null, 3)).toEqual([4, 4, 3])
    expect(parsPorPosicion(propio, null, null, 3)).toEqual([null, null, 3])
  })
})

describe('#1059 coach: resumen hoyo a hoyo y pares del LLM', () => {
  it('un golpe en 0 no es eagle ni suma en la ida', () => {
    const r = resumenHoyoAHoyo([{ scores: [0, 3, 4, 0, 0, 0, 0, 0, 0], par_per_hole: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } }])
    expect(r.totalEagles).toBe(0)
    expect(r.totalBirdies).toBe(1)
    expect(r.front9Count).toBe(2)
    expect(r.front9Sum).toBe(7)
  })

  it('hoyo sin par no cuenta para birdies/eagles', () => {
    const r = resumenHoyoAHoyo([{ scores: [2, 3, 3], par_per_hole: null }])
    expect(r.totalEagles + r.totalBirdies).toBe(0)
  })

  it('ronda de 9 desde el 10: suma en la vuelta, no en la ida', () => {
    const r = resumenHoyoAHoyo([{ scores: [5, 4, 5, 4, 6, 3, 5, 4, 5], par_per_hole: null, metadata: { hoyos: VUELTA_NUMEROS } }])
    expect(r.front9Count).toBe(0)
    expect(r.back9Count).toBe(9)
  })

  it('pares del LLM por posición: 9 desde el 10 recibe los pares del 10..18; sin par no hay entrada', () => {
    const scores = [5, 4, 5, 4, 6, 3, 5, 4, 5]
    expect(paresParaElCoach(scores, null, CATALOGO, VUELTA_NUMEROS)).toEqual(Object.fromEntries(VUELTA.map((p, i) => [i + 1, p])))
    expect(paresParaElCoach(scores, null, null, VUELTA_NUMEROS)).toBeNull()
    expect(paresParaElCoach(scores, null, { 10: 4 }, VUELTA_NUMEROS)).toEqual({ 1: 4 })
  })

  it('el prompt rotula el hoyo real y no pinta par ni resultado sin par', () => {
    const ctx: TaigerContext = {
      player: { name: 'Test', handicap: null, indice: null, total_rounds: 1 },
      stats: {
        avg_score: 90, best_score: 90, real_avg_18h: null, real_avg_9h: 45,
        rounds_18h: 0, rounds_9h: 1, mental_fatigue_delta: null,
        total_birdies: 0, total_eagles: 0, front9_avg: null, back9_avg: 45,
      },
      patterns: [],
      recent_rounds: [{ total_gross: 41, scores: [3, 0, 5, 4, 5, 4, 5, 4, 4], course_pars: { 1: 4 }, hoyos: VUELTA_NUMEROS }],
      last_session: null,
    }
    const out = buildContextString(ctx)
    expect(out).toContain('H10: 3 (par 4) (birdie)')
    expect(out).not.toContain('H11:')
    expect(out).toContain('H12: 5\\n')
    expect(out).not.toMatch(/H1: /)
  })
})

describe('#1059 import', () => {
  it('par fuera de 3..6 se descarta por hoyo; nunca tumba la ronda', () => {
    expect(paresValidosDelImport({ '1': 4, '2': 2, '3': 7, '4': 3, x: 4 })).toEqual({ '1': 4, '4': 3 })
    expect(paresValidosDelImport({ '1': 2 })).toBeNull()
    expect(paresValidosDelImport(null)).toBeNull()
    expect(paresValidosDelImport([4, 4])).toBeNull()
  })

  it('el confirm usa la fuente única (transform por hoyo), no un rango propio', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/app/api/import/confirm/route.ts'), 'utf-8')
    expect(src).toMatch(/par_per_hole: z\.record\(z\.string\(\), z\.unknown\(\)\)\.optional\(\)\.nullable\(\)\.transform\(paresValidosDelImport\)/)
    expect(src).not.toMatch(/min\(2\)\.max\(6\)/)
  })

  it('back 9 con par parcial por número (no la cubre ni es posicional): queda null (lo resuelve el catálogo)', () => {
    const scores = Object.fromEntries(VUELTA_NUMEROS.map(h => [String(h), 4]))
    const parcial = { '1': 4, '2': 4, '10': 4, '11': 3 }
    const t = tarjetaDelImport(scores, parcial)
    expect(t.hoyos).toEqual(VUELTA_NUMEROS)
    expect(t.parPerHole).toBeNull()
  })

  it('back 9 con par ya posicional (claves 1..9, como lo arma Garmin): se deja como vino', () => {
    const scores = Object.fromEntries(VUELTA_NUMEROS.map(h => [String(h), 4]))
    const posicional = Object.fromEntries(VUELTA.map((p, i) => [String(i + 1), p]))
    expect(tarjetaDelImport(scores, posicional).parPerHole).toEqual(posicional)
  })

  it('back 9 con par de 18 claves: se re-numera a posiciones con los pares del 10..18', () => {
    const scores = Object.fromEntries(VUELTA_NUMEROS.map(h => [String(h), 4]))
    const par18 = Object.fromEntries([...IDA, ...VUELTA].map((p, i) => [String(i + 1), p]))
    expect(parPerHoleArray(tarjetaDelImport(scores, par18).parPerHole)).toEqual(VUELTA)
  })

  it('tarjeta desde el 1 con par parcial: se deja como vino (posicional correcto)', () => {
    const t = tarjetaDelImport({ '1': 4, '2': 5 }, { '1': 4 })
    expect(t.parPerHole).toEqual({ '1': 4 })
  })
})

describe('#1059 tarjeta expandida del historial', () => {
  it('sin par: los hoyos quedan con par null (sin símbolo ni vs par), los golpes se muestran', () => {
    const t = tarjetaDelHistorial({ scores: [3, 5, 0, 4, 4, 4, 4, 4, 4], holes_played: 9, par_per_hole: null, metadata: null }, undefined)
    expect(t.hoyos.every(h => h.par === null)).toBe(true)
    expect(t.golpes).toEqual({ '1': 3, '2': 5, '4': 4, '5': 4, '6': 4, '7': 4, '8': 4, '9': 4 })
    expect(t.paresPorPosicion).toEqual(Array(9).fill(null))
  })

  it('ronda de 9 desde el 10 con catálogo: hoyos 10..18 con sus pares y golpes por número real', () => {
    const t = tarjetaDelHistorial({ scores: [5, 4, 5, 4, 6, 3, 5, 4, 5], holes_played: 9, par_per_hole: null, metadata: { hoyos: VUELTA_NUMEROS } }, CATALOGO)
    expect(t.hoyos.map(h => h.numero)).toEqual(VUELTA_NUMEROS)
    expect(t.hoyos.map(h => h.par)).toEqual(VUELTA)
    expect(t.golpes['10']).toBe(5)
    expect(t.golpes['1']).toBeUndefined()
  })

  it('el par de la tarjeta manda sobre el catálogo; un hoyo sin par en ninguna fuente queda null', () => {
    const t = tarjetaDelHistorial({ scores: [4, 4, 4], holes_played: 3, par_per_hole: { '1': 5 }, metadata: null }, { 2: 3 })
    expect(t.hoyos.map(h => h.par)).toEqual([5, 3, null])
  })

  it('RoundCard ya no inventa par 4', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/app/perfil/historial/components/RoundCard.tsx'), 'utf-8')
    expect(src).not.toMatch(/\?\? 4\b/)
    expect(src).toMatch(/tarjetaDelHistorial\(r, cp\)/)
  })
})
