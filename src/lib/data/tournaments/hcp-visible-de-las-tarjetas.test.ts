// El HCP individual visible de una tarjeta de copa de 9 hoyos (Juanjo 8-dic): el course handicap de los 9 que se
// juegan, el MISMO número que reparte el motor; fuera de las copas, 18 como siempre.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { LecturaFallidaError } from '@/lib/red/lectura-fallida'
import { resolverHandicapDisplayDeRonda, resolverCourseHandicap, type CourseData, type CargadorDeCourseData } from '@/golf/core/course-handicap'
import { resolverHandicapDeJuego } from '@/golf/core/playing-handicap'
import { fetchHoyosDelHcpVisiblePorTarjeta, hoyosDelHcpVisibleDe } from './hcp-visible-de-las-tarjetas'

/** La vuelta (10-18) de un tee, con su propio rating: con la que PUNTÚA la tarjeta del Padre-Hijo. */
const vuelta: CourseData = { slope: 128, courseRating: 36.4, par: 36, is9Hole: true }
/** La ida (1-9): la de la Ryder. */
const ida: CourseData = { slope: 124, courseRating: 35.2, par: 36, is9Hole: true }
const de18: CourseData = { slope: 126, courseRating: 71.6, par: 72 }

const ronda = (hoyos?: 9 | 18) => ({ courseId: 'leones', tee: 'azul', finalParTotal: 36, tieneRecorridos: false, hoyosDelHcpVisible: hoyos })

describe('resolverHandicapDisplayDeRonda en la escala de 9 (copas)', () => {
  it.each([[ida, 'ida'], [vuelta, 'vuelta']] as const)('muestra el course handicap del nueve que se juega (%s), idéntico al del motor', async (cd, _mitad) => {
    const cargar: CargadorDeCourseData = vi.fn(async () => de18)
    for (const indice of [0, 4.3, 12.7, 18.2, 27.9, 36]) {
      const visible = await resolverHandicapDisplayDeRonda(indice, cd, ronda(9), new Map(), cargar)
      expect(visible).toBe(resolverCourseHandicap(indice, cd, 9))
      // Las copas juegan al 100 %: lo visible es exactamente lo que reparte el motor.
      expect(visible).toBe(resolverHandicapDeJuego(indice, cd, 9, 100))
      // Nunca el de 18 partido en 2 por casualidad del redondeo: es otra cuenta (se comprueba que no se cargó el 18).
    }
    expect(cargar).not.toHaveBeenCalled()
  })

  it('ida y vuelta dan números distintos con ratings distintos: cada copa ve el de su nueve', async () => {
    const enIda = await resolverHandicapDisplayDeRonda(25, ida, ronda(9), new Map(), vi.fn())
    const enVuelta = await resolverHandicapDisplayDeRonda(25, vuelta, ronda(9), new Map(), vi.fn())
    expect(enIda).not.toBe(enVuelta)
  })

  it('sin la escala (ronda libre o fuera de las copas) sigue a 18', async () => {
    const cargar: CargadorDeCourseData = vi.fn(async () => de18)
    expect(await resolverHandicapDisplayDeRonda(15, ida, ronda(), new Map(), cargar)).toBe(resolverCourseHandicap(15, de18))
    expect(await resolverHandicapDisplayDeRonda(15, ida, ronda(18), new Map(), cargar)).toBe(resolverCourseHandicap(15, de18))
  })
})

type Respuesta = { data: unknown; error: unknown }
function fakeSupabase(respuesta: Respuesta | (() => never)) {
  const inFn = vi.fn(async () => (typeof respuesta === 'function' ? respuesta() : respuesta))
  const select = vi.fn(() => ({ in: inFn }))
  const from = vi.fn(() => ({ select }))
  return { sb: { from } as unknown as SupabaseClient, from, inFn }
}

const RYDER = { hole_count: 9, formato_juego: 'match_play', format: 'match_play', hoyo_inicio: 1 }
const PADRE_HIJO = { hole_count: 9, formato_juego: 'scramble', format: 'scramble', hoyo_inicio: 10 }
const STROKE_9 = { hole_count: 9, formato_juego: 'stroke_play', format: 'stroke_play', hoyo_inicio: 1 }

describe('fetchHoyosDelHcpVisiblePorTarjeta', () => {
  beforeEach(() => vi.mocked(captureError).mockClear())

  it('copas de 9 (Ryder y Padre-Hijo) → 9; stroke play de 9 y ronda libre de 9 → 18', async () => {
    const { sb, inFn } = fakeSupabase({
      data: [
        { ronda_libre_id: 'r-ryder', tournaments: RYDER },
        { ronda_libre_id: 'r-ph', tournaments: [PADRE_HIJO] },
        { ronda_libre_id: 'r-stroke', tournaments: STROKE_9 },
      ],
      error: null,
    })
    const mapa = await fetchHoyosDelHcpVisiblePorTarjeta(sb, [
      { id: 'r-ryder', holes: 9 }, { id: 'r-ph', holes: 9 }, { id: 'r-stroke', holes: 9 }, { id: 'r-libre', holes: 9 }, { id: 'r-18', holes: 18 },
    ])
    expect(hoyosDelHcpVisibleDe(mapa, 'r-ryder')).toBe(9)
    expect(hoyosDelHcpVisibleDe(mapa, 'r-ph')).toBe(9)
    expect(hoyosDelHcpVisibleDe(mapa, 'r-stroke')).toBe(18)
    expect(hoyosDelHcpVisibleDe(mapa, 'r-libre')).toBe(18)
    expect(hoyosDelHcpVisibleDe(mapa, 'r-18')).toBe(18)
    // Solo se preguntan las de 9 hoyos.
    expect(inFn).toHaveBeenCalledWith('ronda_libre_id', ['r-ryder', 'r-ph', 'r-stroke', 'r-libre'])
  })

  it('sin tarjetas de 9 hoyos no lee nada', async () => {
    const { sb, from } = fakeSupabase({ data: [], error: null })
    const mapa = await fetchHoyosDelHcpVisiblePorTarjeta(sb, [{ id: 'r', holes: 18 }])
    expect(mapa.size).toBe(0)
    expect(from).not.toHaveBeenCalled()
  })

  it('lectura con error o que lanza → 18 y se reporta (nunca tumba el scorer)', async () => {
    for (const r of [{ data: null, error: { message: 'timeout', code: '57014' } }, () => { throw new Error('red') }] as const) {
      const { sb } = fakeSupabase(r as Respuesta | (() => never))
      const mapa = await fetchHoyosDelHcpVisiblePorTarjeta(sb, [{ id: 'r-ryder', holes: 9 }])
      expect(hoyosDelHcpVisibleDe(mapa, 'r-ryder')).toBe(18)
    }
    expect(captureError).toHaveBeenCalledTimes(2)
  })

  it('con lanzarSiFalla, error o excepción lanzan LecturaFallidaError (nunca 18 en silencio) y no se reporta acá', async () => {
    for (const [r, codigo] of [[{ data: null, error: { message: 'timeout', code: '57014' } }, '57014'], [() => { throw new Error('red') }, null]] as const) {
      const { sb } = fakeSupabase(r as Respuesta | (() => never))
      const e = await fetchHoyosDelHcpVisiblePorTarjeta(sb, [{ id: 'r-ryder', holes: 9 }], { lanzarSiFalla: true }).catch((x: unknown) => x)
      expect(e).toBeInstanceOf(LecturaFallidaError)
      expect((e as LecturaFallidaError).codigo).toBe(codigo)
    }
    expect(captureError).not.toHaveBeenCalled()
  })

  it('con lanzarSiFalla, un torneo no legible (RLS) no es una falla de lectura: 18 y se reporta', async () => {
    const { sb } = fakeSupabase({ data: [{ ronda_libre_id: 'r-ryder', tournaments: null }], error: null })
    const mapa = await fetchHoyosDelHcpVisiblePorTarjeta(sb, [{ id: 'r-ryder', holes: 9 }], { lanzarSiFalla: true })
    expect(hoyosDelHcpVisibleDe(mapa, 'r-ryder')).toBe(18)
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('torneo no legible (RLS) → 18 y se reporta', async () => {
    const { sb } = fakeSupabase({ data: [{ ronda_libre_id: 'r-ryder', tournaments: null }], error: null })
    const mapa = await fetchHoyosDelHcpVisiblePorTarjeta(sb, [{ id: 'r-ryder', holes: 9 }])
    expect(hoyosDelHcpVisibleDe(mapa, 'r-ryder')).toBe(18)
    expect(captureError).toHaveBeenCalledTimes(1)
  })
})
