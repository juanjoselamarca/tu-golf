/**
 * Board del torneo con tarjetas de 9 hoyos por el 10: el course handicap que puntúa se pide con `hoyoInicio`
 * (ratings y par de la vuelta), y la caché no mezcla la ida con la vuelta del mismo tee.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { CourseData } from '@/golf/core/course-handicap'

const resolverCourseData = vi.fn(async (): Promise<CourseData> => ({ slope: 147, courseRating: 37.3, par: 36, is9Hole: true }))
vi.mock('@/golf/core/course-handicap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/golf/core/course-handicap')>()),
  resolverCourseData: (...args: unknown[]) => resolverCourseData(...(args as [])),
}))

import { fetchRondaLibreJugadoresConCourseHcp } from './leaderboard'

const rondas = [
  { id: 'vuelta', course_id: 'leones', holes: 9, hoyo_inicio: 10, recorridos: null, tees: 'negras', hcp_pct: 100 },
  { id: 'ida', course_id: 'leones', holes: 9, hoyo_inicio: 1, recorridos: null, tees: 'negras', hcp_pct: 100 },
]
const tarjetas = [
  { id: 'j1', nombre: 'Ana', user_id: null, handicap_de_inscripcion: true, scores: {}, handicap: 30, tees: 'negras', ronda_id: 'vuelta' },
  { id: 'j2', nombre: 'Bea', user_id: null, handicap_de_inscripcion: true, scores: {}, handicap: 30, tees: 'negras', ronda_id: 'ida' },
]
const cliente = {
  from: (t: string) => {
    const data = t === 'ronda_libre_jugadores' ? tarjetas : t === 'rondas_libres' ? rondas : []
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order']) q[m] = () => q
    q.in = async () => ({ data, error: null })
    return q
  },
} as unknown as Parameters<typeof fetchRondaLibreJugadoresConCourseHcp>[0]

beforeEach(() => resolverCourseData.mockClear())

describe('fetchRondaLibreJugadoresConCourseHcp — 9 hoyos por el 10', () => {
  it('pide el CourseData de la vuelta para la tarjeta por el 10 y el de la ida para la por el 1', async () => {
    await fetchRondaLibreJugadoresConCourseHcp(cliente, ['vuelta', 'ida'], 36, async () => new Map<string, number>())
    const llamadas = resolverCourseData.mock.calls as unknown[][]
    expect(llamadas).toContainEqual([expect.anything(), 'leones', 'negras', 9, 36, null, { hoyoInicio: 10, lanzarSiFalla: true }])
    expect(llamadas).toContainEqual([expect.anything(), 'leones', 'negras', 9, 36, null, { hoyoInicio: 1, lanzarSiFalla: true }])
  })
})
