// @vitest-environment node
/**
 * Ronda de 9 hoyos por el 10 (la vuelta): el course handicap se mide con el CR/slope de la VUELTA y el par de los
 * hoyos 10-18, no con los de la ida. Antes `resolverCourseData` usaba siempre los de la ida, así que una ronda neta
 * de 9 por el 10 en Los Leones puntuaba con la dificultad de los otros 9 hoyos. Datos reales de prod (8-dic-2026).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const captureError = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@/lib/error-tracking', () => ({ captureError }))

import { teesComoLosDevuelveLaBase } from '@/test/tees-por-prefijo'
import { resolverCourseData, resolverCourseHandicap } from './course-handicap'

function makeQuery(result: { data: unknown }) {
  let patron: string | undefined
  const q: Record<string, unknown> = {
    select: () => q, eq: () => q, ilike: (_c: string, p: string) => { patron = p; return q }, in: () => q, order: () => q, limit: () => q,
    maybeSingle: () => Promise.resolve(result),
    single: () => Promise.resolve(result),
    then: (onF: (v: { data: unknown }) => unknown, onR?: (e: unknown) => unknown) => Promise.resolve(patron === undefined ? result : { ...(result as object), data: teesComoLosDevuelveLaBase(result.data, patron) }).then(onF, onR),
  }
  return q
}

// Los Leones (VARONES), tal cual en prod: par 36 en la ida (1-9) y 36 en la vuelta (10-18).
const PARES = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 4, 3, 4, 4, 5, 5]
const HOYOS = PARES.map((par, i) => ({ numero: i + 1, par }))
const NEGRAS = { rating: 75.1, slope: 142, front_course_rating: 37.8, front_slope_rating: 137, back_course_rating: 37.3, back_slope_rating: 147 }
const DORADO = { rating: 68.3, slope: 121, front_course_rating: null, front_slope_rating: null, back_course_rating: null, back_slope_rating: null }
const CANCHA = { par_total: 72, course_rating: 73.3, slope_rating: 136 }

function supa(tee: unknown): SupabaseClient {
  return {
    from(table: string) {
      if (table === 'course_tees') return makeQuery({ data: tee })
      if (table === 'course_holes') return makeQuery({ data: HOYOS })
      if (table === 'courses') return makeQuery({ data: CANCHA })
      return makeQuery({ data: null })
    },
  } as unknown as SupabaseClient
}

beforeEach(() => {
  captureError.mockClear()
  vi.unstubAllGlobals()
})

describe('resolverCourseData — ronda de 9 por el 10 se mide con la vuelta', () => {
  it('por el 10: CR/slope de la vuelta (37.3/147) y par de los hoyos 10-18', async () => {
    const cd = await resolverCourseData(supa(NEGRAS), 'leones', 'negras', 9, 72, null, { hoyoInicio: 10 })
    expect(cd).toEqual({ slope: 147, courseRating: 37.3, par: 36, is9Hole: true })
    // Índice 30: (15 × 147/113) + (37.3 − 36) = 19.51 + 1.3 = 20.81 → 21. Con la ida daba 20.
    expect(resolverCourseHandicap(30, cd)).toBe(21)
  })

  it('por el 1 (la Ryder): sigue igual, CR/slope de la ida (37.8/137)', async () => {
    const cd = await resolverCourseData(supa(NEGRAS), 'leones', 'negras', 9, 72, null, { hoyoInicio: 1 })
    expect(cd).toEqual({ slope: 137, courseRating: 37.8, par: 36, is9Hole: true })
    // (15 × 137/113) + (37.8 − 36) = 18.19 + 1.8 = 19.99 → 20.
    expect(resolverCourseHandicap(30, cd)).toBe(20)
  })

  it('sin hoyoInicio = por el 1 (comportamiento de siempre)', async () => {
    const sin = await resolverCourseData(supa(NEGRAS), 'leones', 'negras', 9, 72, null)
    const conUno = await resolverCourseData(supa(NEGRAS), 'leones', 'negras', 9, 72, null, { hoyoInicio: 1 })
    expect(sin).toEqual(conUno)
  })

  it('salida en el 5 (9 hoyos que cruzan de nueve): ratings Y par de la ida, nunca el par de los hoyos 5-13', async () => {
    // Par de 5-13 en Los Leones = 35; el de la ida = 36. Mezclarlos movía el CH un golpe.
    const cd = await resolverCourseData(supa(NEGRAS), 'leones', 'negras', 9, 72, null, { hoyoInicio: 5 })
    expect(cd).toEqual({ slope: 137, courseRating: 37.8, par: 36, is9Hole: true })
  })

  it('18 hoyos: hoyoInicio no cambia nada (rating y slope de 18)', async () => {
    const por1 = await resolverCourseData(supa(NEGRAS), 'leones', 'negras', 18, 72, null, { hoyoInicio: 1 })
    const por10 = await resolverCourseData(supa(NEGRAS), 'leones', 'negras', 18, 72, null, { hoyoInicio: 10 })
    expect(por10).toEqual(por1)
    expect(por10).toMatchObject({ slope: 142, courseRating: 75.1, par: 72 })
  })
})

describe('resolverCourseData — tee sin rating de 9 publicado (dorado): se aproxima y queda registrado', () => {
  it('juega con la aproximación y avisa una sola vez por cancha, tee y nueve', async () => {
    const a = await resolverCourseData(supa(DORADO), 'leones-aviso', 'dorado', 9, 72, null, { hoyoInicio: 10 })
    await resolverCourseData(supa(DORADO), 'leones-aviso', 'dorado', 9, 72, null, { hoyoInicio: 10 })
    expect(a).toMatchObject({ slope: 121, par: 36, is9Hole: true })
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      context: 'golf.course-handicap.rating-9-aproximado',
      level: 'warning',
      meta: expect.objectContaining({ courseId: 'leones-aviso', tee: 'dorado', mitad: 'back', nueve: 'vuelta (10-18)' }),
    }))
    // La ida es otro dato faltante: se avisa aparte.
    await resolverCourseData(supa(DORADO), 'leones-aviso', 'dorado', 9, 72, null, { hoyoInicio: 1 })
    expect(captureError).toHaveBeenCalledTimes(2)
  })

  it('en el navegador no avisa (cada carga del scorer escribía en error_logs): solo el servidor', async () => {
    vi.stubGlobal('window', {})
    const cd = await resolverCourseData(supa(DORADO), 'leones-navegador', 'dorado', 9, 72, null, { hoyoInicio: 10 })
    expect(cd).toMatchObject({ slope: 121, is9Hole: true })
    expect(captureError).not.toHaveBeenCalled()
  })

  it('sin tee en el catálogo, el eslabón `courses` también aproxima: avisa', async () => {
    const cd = await resolverCourseData(supa(null), 'leones-courses', 'manual', 9, 72, null, { hoyoInicio: 10 })
    // CR 73.3 de la cancha en escala de 9 (÷2), slope 136, par de la vuelta.
    expect(cd).toEqual({ slope: 136, courseRating: 36.65, par: 36, is9Hole: true })
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      meta: expect.objectContaining({ courseId: 'leones-courses', tee: 'manual', mitad: 'back', fuente: 'courses' }),
    }))
  })

  it('un back_course_rating = 0 es «no publicado»: aproxima con el tee (CR18/2, slope de la vuelta) y avisa', async () => {
    const cd = await resolverCourseData(supa({ ...NEGRAS, back_course_rating: 0 }), 'leones-cero', 'negras', 9, 72, null, { hoyoInicio: 10 })
    expect(cd).toEqual({ slope: 147, courseRating: 37.55, par: 36, is9Hole: true })
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      meta: expect.objectContaining({ courseId: 'leones-cero', mitad: 'back', fuente: 'tee' }),
    }))
  })

  it('con el rating de 9 publicado no avisa', async () => {
    await resolverCourseData(supa(NEGRAS), 'leones-sin-aviso', 'negras', 9, 72, null, { hoyoInicio: 10 })
    expect(captureError).not.toHaveBeenCalled()
  })
})
