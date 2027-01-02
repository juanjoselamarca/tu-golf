/**
 * `fetchSetupDeCancha`: una lectura que falla NO es una cancha sin ese dato. Antes solo los tees lanzaban: si fallaban los
 * hijos o los hoyos, una cancha de 27 pasaba por simple y su ronda se creaba sin `recorridos`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Respuesta = { data: unknown; error: { message: string } | null; count?: number | null }

/** Las cinco lecturas más la de los hoyos de los hijos, cada una con su respuesta. */
const base = vi.hoisted(() => ({ respuestas: {} as Record<string, unknown> }))

function consulta(tabla: string) {
  let cual = tabla
  const q = {
    select(columnas: string, opciones?: { head?: boolean }) {
      if (tabla === 'course_holes') cual = opciones?.head ? 'conteo' : columnas.includes('recorrido') ? 'hoyos' : 'hoyos-de-hijos'
      return q
    },
    eq(columna: string) {
      if (tabla === 'courses') cual = columna === 'parent_id' ? 'hijos' : 'cancha'
      return q
    },
    in: () => q,
    order: () => q,
    maybeSingle: () => q,
    then: (ok: (r: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(base.respuestas[cual]).then(ok, no),
  }
  return q
}
vi.mock('@/lib/supabase', () => ({ createClient: () => ({ from: consulta }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { fetchSetupDeCancha } from './ronda-libre-nueva'

const filas = (data: unknown, count: number | null = null): Respuesta => ({ data, error: null, count })
const FALLO: Respuesta = { data: null, error: { message: 'red' }, count: null }
const hoyosDe = (...cursos: string[]) => cursos.flatMap(course_id => Array.from({ length: 9 }, () => ({ course_id })))
const nueve = (recorrido: string | null) => Array.from({ length: 9 }, () => ({ recorrido, par: 4 }))

/** Una cancha de 27: tres nueves como hijos del club. */
const DE_27 = {
  cancha: filas({ par_total: 72, course_rating: 71, slope_rating: 128 }),
  conteo: filas(null, 18),
  course_tees: filas([{ nombre: 'azul', yardaje_total: 6300, rating: 71, slope: 128, genero: null }, { nombre: 'rojo', yardaje_total: 5200, rating: 72, slope: 130, genero: 'F' }]),
  hijos: filas(['Este', 'Norte', 'Sur'].map(n => ({ id: n, loop_nombre: n, par_total: 36 }))),
  'hoyos-de-hijos': filas(hoyosDe('Este', 'Norte', 'Sur')),
  hoyos: filas([]),
}
/** La misma cancha en el modelo antiguo: los nueves viven en `course_holes.recorrido`. */
const LEGACY = { ...DE_27, conteo: filas(null, 27), hijos: filas([]), hoyos: filas([...nueve('Norte'), ...nueve('Sur'), ...nueve('Este')]) }

beforeEach(() => { base.respuestas = { ...DE_27 } })

describe('fetchSetupDeCancha', () => {
  it('con todo leído entrega detalles, tees y nueves (hijos y modelo antiguo)', async () => {
    const setup = await fetchSetupDeCancha('c')
    expect(setup.details).toMatchObject({ par_total: 72, has_holes: true })
    expect(setup.tees.map(t => t.nombre)).toEqual(['azul', 'rojo'])
    expect(setup.loops.map(l => l.recorrido)).toEqual(['Este', 'Norte', 'Sur'])
    base.respuestas = { ...LEGACY }
    expect((await fetchSetupDeCancha('c')).loops.map(l => l.recorrido)).toEqual(['Este', 'Norte', 'Sur'])
  })

  it.each([
    ['la cancha (el par no llegaría)', 'cancha', DE_27],
    ['el conteo de hoyos (saldría un «Datos parciales» falso)', 'conteo', DE_27],
    ['los tees', 'course_tees', DE_27],
    ['los hijos (una de 27 pasaría por simple)', 'hijos', DE_27],
    ['los hoyos de los hijos', 'hoyos-de-hijos', DE_27],
    ['los hoyos con su recorrido, en el modelo antiguo', 'hoyos', LEGACY],
  ])('si falla la lectura de %s, lanza', async (_, cual, sana) => {
    base.respuestas = { ...sana, [cual]: FALLO }
    await expect(fetchSetupDeCancha('c')).rejects.toEqual({ message: 'red' })
  })

  it('«sin filas» es una respuesta: cancha simple, sin hoyos ni tees cargados', async () => {
    base.respuestas = { ...DE_27, conteo: filas(null, 0), course_tees: filas([]), hijos: filas([]), hoyos: filas([]) }
    expect(await fetchSetupDeCancha('c')).toMatchObject({ details: { has_holes: false }, tees: [], loops: [] })
  })

  it('una cancha que ya no está en el catálogo no es un fallo de lectura', async () => {
    base.respuestas = { ...DE_27, cancha: filas(null), conteo: filas(null, 0), hijos: filas([]) }
    expect((await fetchSetupDeCancha('c')).details).toBeNull()
  })
})
