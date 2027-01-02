// Las cartas de damas de FedeGolf, tal como están en la base: cuáles se juegan con la ficha de varones, y que a la dama no le cambia el número.
import { describe, expect, it, vi } from 'vitest'
import { clienteDeLaSemilla, semilla } from '@/app/ronda-libre/nueva/__fixtures__/cliente-de-la-semilla'
import { cargarCourseData, resolverCourseHandicap } from '@/golf/core/course-handicap'
import { esTeeRojo } from '@/golf/courses/tee-solo-damas'
import { leerCartaDeVarones } from './carta-de-varones'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/supabase', async () => {
  const { clienteDeLaSemilla: cliente } = await import('@/app/ronda-libre/nueva/__fixtures__/cliente-de-la-semilla')
  return { createClient: cliente }
})

const teesDe = (id: unknown) => semilla.tablas.course_tees.filter(t => t.course_id === id) as unknown as Parameters<typeof leerCartaDeVarones>[2]
const ficha = (id: string) => semilla.tablas.courses.find(c => c.id === id)!
const LEONES = '348ce623-f548-4605-b050-5f8d1e02981b'
const SOLO_ROJO = semilla.tablas.courses.filter(c => c.activa && !c.canonical_course_id && teesDe(c.id).length > 0 && teesDe(c.id).every(t => esTeeRojo(t.nombre)))

describe('leerCartaDeVarones', () => {
  it('las cartas que solo publican el Rojo llevan a la de varones de la misma cancha; con otro par o sin hoyos que comparar, no', async () => {
    expect(SOLO_ROJO.length).toBeGreaterThan(50)
    const sinResolver: string[] = []
    for (const c of SOLO_ROJO) {
      const id = await leerCartaDeVarones(clienteDeLaSemilla(), c.id as string, teesDe(c.id))
      if (!id) { sinResolver.push(c.nombre as string); continue }
      expect(ficha(id).nombre).toBe((c.nombre as string).replace('(DAMAS)', '(VARONES)'))
      // La dama, desde el Rojo, tiene el mismo HCP en las dos fichas; el varón, desde Blanco, uno de verdad.
      const par = c.par_total as number
      for (const holes of [18, 9]) {
        const enLaSuya = await cargarCourseData(c.id as string, 'rojo', holes, par)
        const enVarones = await cargarCourseData(id, 'rojo', holes, par)
        for (const indice of [-1.5, 12.4, 36]) expect(resolverCourseHandicap(indice, enVarones), c.nombre as string).toBe(resolverCourseHandicap(indice, enLaSuya))
      }
      expect(await cargarCourseData(id, 'blanco', 18, par), c.nombre as string).toMatchObject({ slope: teesDe(id).find(t => t.nombre === 'blanco')!.slope })
    }
    expect(sinResolver.sort()).toEqual([
      // Sin hoyos en ninguna de las dos fichas: Barquito Chanaral e Iquique. Con otro par: El Alba y Papudo.
      'C.G. Barquito Chanaral - Barquito Chanaral (DAMAS)', 'C.G. El Alba - El Alba (DAMAS)', 'C.G. Papudo - Papudo (DAMAS)', 'Iquique C.C. - Iquique (DAMAS)',
    ])
  })
  it('con dos fichas de varones para la misma cancha no se elige ninguna', async () => {
    const leones = SOLO_ROJO.find(c => c.id === LEONES)!
    const varones = ficha((await leerCartaDeVarones(clienteDeLaSemilla(), LEONES, teesDe(LEONES)))!)
    const { courses, course_tees, course_holes } = semilla.tablas
    // Una copia idéntica con un id menor y otra con uno mayor: ninguna le gana a la otra por el orden.
    for (const id of ['00000000-0000-4000-8000-000000000000', 'ffffffff-ffff-4fff-8fff-ffffffffffff']) {
      semilla.tablas.courses = [...courses, { ...varones, id }]
      semilla.tablas.course_tees = [...course_tees, ...course_tees.filter(t => t.course_id === varones.id).map(t => ({ ...t, course_id: id }))]
      semilla.tablas.course_holes = [...course_holes, ...course_holes.filter(h => h.course_id === varones.id).map(h => ({ ...h, course_id: id }))]
      expect(await leerCartaDeVarones(clienteDeLaSemilla(), leones.id as string, teesDe(LEONES))).toBeNull()
    }
    Object.assign(semilla.tablas, { courses, course_tees, course_holes })
  })
  it('una carta con tees de varones no consulta la base; si una lectura falla, lanza', async () => {
    const leones = SOLO_ROJO.find(c => c.id === LEONES)!
    semilla.consultas = 0
    expect(await leerCartaDeVarones(clienteDeLaSemilla(), 'x', [{ nombre: 'blanco', rating: 70, slope: 120 }])).toBeNull()
    expect(semilla.consultas).toBe(0)
    const cliente = clienteDeLaSemilla()
    const sinHoyos = { from: (t: string) => { if (t === 'course_holes') throw new Error('sin señal'); return cliente.from(t) } } as typeof cliente
    await expect(leerCartaDeVarones(sinHoyos, leones.id as string, teesDe(leones.id))).rejects.toThrow('sin señal')
  })
})
