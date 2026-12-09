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
import { parDelCatalogoPorNombreDeCancha } from '@/golf/courses/par-del-catalogo'
import { ImportRoundSchema } from '@/lib/import/esquema-confirmar'
import { completarParConCatalogo, posicionesSinPar } from '@/lib/data/import-tarjeta'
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

  it('el esquema del confirm deja pasar la ronda con par ausente, null, vacío o inválido (safeParse real)', () => {
    const ronda = {
      tempId: 't1', played_at: '2026-12-01', course_name: 'C.G. Los Leones', total_gross: 45, holes_played: 9,
      scores: Object.fromEntries(IDA.map((_, i) => [String(i + 1), 5])),
      import_confidence: 0.9,
      validation: { valid: true, holesPlayed: 9, issues: [] },
    }
    const casos: Array<[string, unknown, Record<string, number> | null | undefined]> = [
      ['ausente', undefined, undefined],
      ['null', null, null],
      ['{}', {}, null],
      ['{"5":7}', { '5': 7 }, null],
    ]
    for (const [nombre, par, esperado] of casos) {
      const r = ImportRoundSchema.safeParse(par === undefined ? ronda : { ...ronda, par_per_hole: par })
      expect(r.success, nombre).toBe(true)
      if (r.success) expect(r.data.par_per_hole ?? undefined, nombre).toEqual(esperado ?? undefined)
    }
    // Un par inválido entre válidos se pierde sólo en ese hoyo.
    const mixto = ImportRoundSchema.safeParse({ ...ronda, par_per_hole: { '1': 4, '2': 2, '3': 3 } })
    expect(mixto.success && mixto.data.par_per_hole).toEqual({ '1': 4, '3': 3 })
  })

  it('back 9 por número al que se le descartó un par: conserva los otros 8, renumerados por posición', () => {
    const scores = Object.fromEntries(VUELTA_NUMEROS.map(h => [String(h), 4]))
    const par = Object.fromEntries(VUELTA_NUMEROS.map((h, i) => [String(h), VUELTA[i]]))
    delete par['13']
    const t = tarjetaDelImport(scores, par)
    expect(t.hoyos).toEqual(VUELTA_NUMEROS)
    const esperado = Object.fromEntries(VUELTA.map((p, i) => [String(i + 1), p]))
    delete esperado['4']
    expect(t.parPerHole).toEqual(esperado)
  })

  it('back 9 con par 1..9 al que le falta un hoyo: posición ≠ número → null (rellena el catálogo)', () => {
    const scores = Object.fromEntries(VUELTA_NUMEROS.map(h => [String(h), 4]))
    const par = Object.fromEntries(VUELTA.map((p, i) => [String(i + 1), p]))
    delete par['5']
    expect(tarjetaDelImport(scores, par).parPerHole).toBeNull()
  })

  it('foto de 9 hoyos con el 4 en blanco y el par del 9 descartado: null, nunca un par corrido', () => {
    const scores: Record<string, number | null> = Object.fromEntries(IDA.map((_, i) => [String(i + 1), 5]))
    scores['4'] = null
    const par = Object.fromEntries(IDA.map((p, i) => [String(i + 1), p]))
    delete par['9']
    const t = tarjetaDelImport(scores, par)
    expect(t.hoyos).toEqual([1, 2, 3, 5, 6, 7, 8, 9])
    expect(t.parPerHole).toBeNull()
  })

  it('Garmin y foto no inventan par: sin un catálogo cierto el par va undefined', () => {
    const conRecorridos = [
      ...IDA.map((par, i) => ({ recorrido: 'Norte', numero: i + 1, par })),
      ...VUELTA.map((par, i) => ({ recorrido: 'Sur', numero: i + 1, par })),
    ]
    expect(parDelCatalogoPorNombreDeCancha([], 'Cancha desconocida', 18)).toBeUndefined()
    expect(parDelCatalogoPorNombreDeCancha(conRecorridos, 'Club sin combinación', 18)).toBeUndefined()
    expect(parDelCatalogoPorNombreDeCancha(conRecorridos, 'Club ~ Norte-Sur', 18)).toEqual(
      Object.fromEntries([...IDA, ...VUELTA].map((p, i) => [String(i + 1), p])))
  })

  it('al guardar, la tarjeta manda y el catálogo rellena sólo las posiciones sin par', () => {
    const catalogo = Object.fromEntries(IDA.map((p, i) => [String(i + 1), p]))
    const propio = { '1': 5, '2': 4, '4': 5 } // el 3 se descartó (par mal leído)
    const completo = completarParConCatalogo(propio, catalogo, 9)
    expect(completo).toEqual({ ...catalogo, '1': 5, '2': 4, '4': 5 })
    expect(parPerHoleArray(completo)).toHaveLength(9)
    expect(posicionesSinPar(propio, 9)).toBe(6)
    expect(posicionesSinPar(completo, 9)).toBe(0)
    expect(completarParConCatalogo(null, null, 9)).toBeNull()
    expect(completarParConCatalogo(propio, null, 9)).toEqual(propio)
  })

  it('back 9 con par que trae claves > 9 (no puede ser posicional): se lee por número', () => {
    const scores = Object.fromEntries(VUELTA_NUMEROS.map(h => [String(h), 4]))
    const parcial = { '1': 4, '2': 4, '10': 4, '11': 3 }
    const t = tarjetaDelImport(scores, parcial)
    expect(t.hoyos).toEqual(VUELTA_NUMEROS)
    expect(t.parPerHole).toEqual({ '1': 4, '2': 3 })
    expect(tarjetaDelImport(scores, { '19': 4 }).parPerHole).toBeNull()
  })

  it('back 9 con par de los 18 al que le falta el 14: 8 pares por número, sin la posición 5', () => {
    const scores = Object.fromEntries(VUELTA_NUMEROS.map(h => [String(h), 4]))
    const par18 = Object.fromEntries([...IDA, ...VUELTA].map((p, i) => [String(i + 1), p]))
    delete par18['14']
    const t = tarjetaDelImport(scores, par18)
    const esperado = Object.fromEntries(VUELTA.map((p, i) => [String(i + 1), p]))
    delete esperado['5']
    expect(t.parPerHole).toEqual(esperado)
    expect(Object.keys(t.parPerHole!)).toHaveLength(8)
  })

  it('hoyos 2..10 con par posicional 1..9 sin el "1": ambiguo (posición ≠ número) → null, rellena el catálogo', () => {
    const numeros = [2, 3, 4, 5, 6, 7, 8, 9, 10]
    const scores = Object.fromEntries(numeros.map(h => [String(h), 4]))
    const posicional = Object.fromEntries(IDA.map((p, i) => [String(i + 1), p]))
    delete posicional['1']
    expect(tarjetaDelImport(scores, posicional).parPerHole).toBeNull()
    // Aunque todos los pares sean iguales, las lecturas cubren posiciones distintas: también null.
    const plano = Object.fromEntries(numeros.slice(0, 8).map(h => [String(h), 4]))
    expect(tarjetaDelImport(scores, plano).parPerHole).toBeNull()
  })

  it('back 9 con par 1..9 (ya no lo arma ningún import): posición ≠ número → null, rellena el catálogo', () => {
    const scores = Object.fromEntries(VUELTA_NUMEROS.map(h => [String(h), 4]))
    const posicional = Object.fromEntries(VUELTA.map((p, i) => [String(i + 1), p]))
    expect(tarjetaDelImport(scores, posicional).parPerHole).toBeNull()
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
