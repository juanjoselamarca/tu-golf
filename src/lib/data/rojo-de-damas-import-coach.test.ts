// El rojo de una jugadora en una ficha VARONES sale de la carta de DAMAS hermana (`resolverRatingsDeLaFicha`): el
// import calcula el tope de doble bogey con el SI de esa carta y el coach usa su par total (El Alba: 68 vs 70).
import { describe, expect, it, vi } from 'vitest'

const ratings = vi.hoisted(() => ({ actual: null as null | Record<string, unknown> }))
vi.mock('@/lib/data/course-tees', () => ({ resolveTeeRatingsForCourse: vi.fn(async () => ratings.actual) }))
const ajusteRecibido = vi.hoisted(() => ({ fila: null as null | Record<string, unknown> }))
vi.mock('./ajuste-whs-fila', async (orig) => ({
  ...(await orig<typeof import('./ajuste-whs-fila')>()),
  grossAjustadoAlGuardar: vi.fn(async (_sb: unknown, fila: Record<string, unknown>) => { ajusteRecibido.fila = fila; return null }),
  fetchIndiceParaTope: vi.fn(async () => 10),
}))
vi.mock('@/lib/resolve-course', () => ({ resolveCourse: vi.fn() }))

import { resolverTarjetaImportada } from './import-tarjeta'
import { computePlayingHandicapForCoach } from './coach-handicap'

const ROJO_DAMAS = { cr: 72.3, slope: 124, nineHoleRatings: null, fichaDeLosHoyos: 'ficha-damas' }

describe('import: el tope usa la carta de la que salió el rating', () => {
  const fake = { from: () => { const b: Record<string, unknown> = {}; for (const m of ['select', 'eq', 'in', 'order']) b[m] = () => b; b.then = (r: (v: unknown) => void) => r({ data: [], error: null }); return b } }
  const tarjeta = {
    userId: 'u1', courseName: 'El Alba (VARONES)', courseId: 'ficha-varones', teeColor: 'rojo',
    parPerHole: Object.fromEntries(Array.from({ length: 18 }, (_, i) => [String(i + 1), 4])),
    scores: Array(18).fill(5), totalGross: 90, holesPlayed: 18, formatoJuego: 'stroke_play', source: 'manual', playedAt: '2026-12-01', metadata: {},
  }
  it('rojo de la carta DAMAS: el ajuste lee la ficha DAMAS; la tarjeta sigue en su ficha', async () => {
    ratings.actual = ROJO_DAMAS
    const r = await resolverTarjetaImportada(fake as never, tarjeta as never, { indice: 10, default_tee_color: null, genero: 'F' } as never)
    expect(ajusteRecibido.fila?.course_id).toBe('ficha-damas')
    expect(r.courseId).toBe('ficha-varones')
  })
  it('un tee de la propia ficha: el ajuste lee la propia ficha', async () => {
    ratings.actual = { cr: 70, slope: 120, nineHoleRatings: null }
    await resolverTarjetaImportada(fake as never, { ...tarjeta, teeColor: 'blanco' } as never, null)
    expect(ajusteRecibido.fila?.course_id).toBe('ficha-varones')
  })
})

describe('coach: el par total es el de la carta del rating', () => {
  const pares: Record<string, number> = { 'ficha-varones': 70, 'ficha-damas': 68 }
  const leidos: string[] = []
  const sb = {
    from(tabla: string) {
      if (tabla === 'profiles') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { indice: 10, genero: 'F', default_tee_color: 'rojo' }, error: null }) }) }) }
      return {
        select: (cols: string) => ({
          ilike: async () => ({ data: [{ id: 'ficha-varones', nombre: 'C.G. El Alba - El Alba (VARONES)', fuente: 'fedegolf', canonical_course_id: null }], error: null }),
          eq: (_c: string, id: string) => ({
            maybeSingle: async () => {
              if (cols.includes('par_total')) { leidos.push(id); return { data: { par_total: pares[id] }, error: null } }
              return { data: { id, nombre: 'C.G. El Alba - El Alba (VARONES)', canonical_course_id: null }, error: null }
            },
          }),
        }),
      }
    },
  }
  it('rojo de la carta DAMAS: CH = índice × slope/113 + (CR − par de DAMAS)', async () => {
    ratings.actual = ROJO_DAMAS
    const r = await computePlayingHandicapForCoach(sb as never, 'u1', { course: 'El Alba' })
    expect(leidos.at(-1)).toBe('ficha-damas')
    expect(r.ok).toBe(true)
    // 10 × 124/113 + (72,3 − 68) = 15,27 → 15 (con el par de VARONES, 70, daría 13).
    if (r.ok) expect(r.handicap_de_juego).toBe(15)
  })
})
