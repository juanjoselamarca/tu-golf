/**
 * Parte B del rojo solo de damas (18-dic-2026): en una ronda libre sobre la ficha VARONES de FedeGolf, el rojo es el
 * de la carta de DAMAS hermana («Rojo · Damas»), con su rating real; la fila rojo/M nunca se usa. Cubre los cuatro
 * caminos que leen el tee por nombre: la lista del asistente, el rating en vivo (`resolverCourseData`), el de la
 * finalización (`fetchRatingsDelTee`) y el de importar/coach (`resolveTeeRatingsForCourse`).
 *
 * La fila rojo/M lleva a propósito un rating DISTINTO al de damas (72,3/124 contra 72,7/130) para ver cuál se usa.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

type Fila = Record<string, unknown>
type Tablas = Record<string, Fila[]>

let tablas: Tablas = {}
/** Tabla cuya lectura falla (null = ninguna). */
let tablaQueFalla: string | null = null
/** Falla buscar la carta hermana (lo que se filtra por `fedegolf_club_id`). */
let clubQueFalla = false
const consultas: string[] = []

/** Supabase en memoria: lo justo de PostgREST que usan estos caminos (eq, in, ilike, order, limit, single, embebido). */
function fakeSupabase(): SupabaseClient {
  function from(tabla: string) {
    let filas = [...(tablas[tabla] ?? [])]
    let embebe = false
    let porClub = false
    const q = {
      select(cols: string) {
        consultas.push(`${tabla}:${cols.includes('!inner') ? 'club' : 'ficha'}`)
        embebe = cols.includes('courses!inner')
        if (embebe) filas = filas.map((f) => ({ ...f, courses: (tablas.courses ?? []).find((c) => c.id === f.course_id) ?? null }))
        return q
      },
      eq(col: string, val: unknown) {
        if (col.endsWith('fedegolf_club_id')) porClub = true
        filas = filas.filter((f) => {
          if (!col.includes('.')) return f[col] === val
          const [rel, c] = col.split('.')
          return (f[rel] as Fila | null)?.[c] === val
        })
        return q
      },
      in(col: string, vals: unknown[]) { filas = filas.filter((f) => vals.includes(f[col])); return q },
      is(col: string, val: unknown) { filas = filas.filter((f) => (f[col] ?? null) === val); return q },
      ilike(col: string, patron: string) {
        const re = new RegExp('^' + patron.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i')
        filas = filas.filter((f) => re.test(String(f[col] ?? '')))
        return q
      },
      order(col: string, { ascending = true }: { ascending?: boolean } = {}) {
        filas.sort((a, b) => {
          const x = a[col] as number | null, y = b[col] as number | null
          if (x == null && y == null) return 0
          if (x == null) return ascending ? 1 : -1
          if (y == null) return ascending ? -1 : 1
          return ascending ? x - y : y - x
        })
        return q
      },
      limit(n: number) { filas = filas.slice(0, n); return q },
      maybeSingle() { return Promise.resolve({ data: filas[0] ?? null, error: null }) },
      single() {
        return Promise.resolve(filas.length === 1 ? { data: filas[0], error: null } : { data: null, error: { message: 'no single' } })
      },
      then(ok: (r: { data: Fila[]; error: null; count: number }) => unknown, ko?: (e: unknown) => unknown) {
        if (tabla === tablaQueFalla || (porClub && clubQueFalla)) return Promise.resolve({ data: null, error: { message: 'red' }, count: null }).then(ok as never, ko)
        return Promise.resolve({ data: filas, error: null, count: filas.length }).then(ok, ko)
      },
    }
    return q
  }
  return { from } as unknown as SupabaseClient
}

vi.mock('@/lib/supabase', () => ({ createClient: () => fakeSupabase() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { resolveTeeRatingsForCourse, teeDeLaFichaPorNombre } from './course-tees'
import { fetchRatingsDelTee } from './ronda-libre-finalizar'
import { fetchSetupDeCancha, fetchTeesDeCancha } from './ronda-libre-nueva'
import { resolverCourseData } from '@/golf/core/course-handicap'
import { teesConRojoDeDamas } from '@/golf/courses/tee-solo-damas'

const VARONES = { id: 'v', nombre: 'C.G. Las Brisas - Sur - Norte (VARONES)', fedegolf_club_id: 9, slope_rating: 128, course_rating: 71, par_total: 72 }
const DAMAS = { id: 'd', nombre: 'C.G. Las Brisas - Sur - Norte (DAMAS)', fedegolf_club_id: 9, slope_rating: 133, course_rating: 76, par_total: 72 }
const SIN_GENERO = { id: 's', nombre: 'Club Sin Carta', fedegolf_club_id: null, slope_rating: 120, course_rating: 70, par_total: 72 }

const tee = (id: string, course_id: string, nombre: string, genero: string | null, rating: number, slope: number, yardaje_total: number | null) =>
  ({ id, course_id, nombre, genero, rating, slope, yardaje_total, front_course_rating: null, front_slope_rating: null, back_course_rating: null, back_slope_rating: null })

const azulM = tee('v-azul', 'v', 'azul', 'M', 71.9, 132, 6300)
const blancoM = tee('v-blanco', 'v', 'blanco', 'M', 70.1, 127, 5900)
const rojoM = tee('v-rojo', 'v', 'rojo', 'M', 72.3, 124, 5200) // la fila que no existe
const azulF = tee('d-azul', 'd', 'azul', 'F', 77.5, 140, 6300)
const rojoF = tee('d-rojo', 'd', 'rojo', 'F', 72.7, 130, 5200)

function cargar(conRojoM: boolean) {
  tablas = {
    courses: [VARONES, DAMAS, SIN_GENERO],
    course_tees: [azulM, blancoM, ...(conRojoM ? [rojoM] : []), azulF, rojoF],
    // La carta de DAMAS con sus hoyos (el recálculo con su rojo lee de ella el par y el SI).
    course_holes: Array.from({ length: 18 }, (_, i) => ({ id: `dh${i}`, course_id: 'd', numero: i + 1, par: 4, stroke_index: i + 1 })),
  }
}

beforeEach(() => { consultas.length = 0; tablaQueFalla = null; clubQueFalla = false; cargar(true) })

describe('ronda libre en ficha VARONES: el rojo es el de DAMAS', () => {
  it.each([true, false])('rating en vivo (resolverCourseData) con rojo de damas, haya o no fila rojo/M (%s)', async (conRojoM) => {
    cargar(conRojoM)
    const cd = await resolverCourseData(fakeSupabase(), 'v', 'rojo', 18, 72, null)
    expect(cd).toMatchObject({ courseRating: 72.7, slope: 130 })
  })

  it.each([true, false])('rating al finalizar (fetchRatingsDelTee) con rojo de damas (%s)', async (conRojoM) => {
    cargar(conRojoM)
    const r = await fetchRatingsDelTee(fakeSupabase() as never, 'v', 'rojo', Array.from({ length: 18 }, (_, i) => i + 1))
    expect(r).toMatchObject({ cr: 72.7, slope: 130 })
  })

  // #1236: una jugadora en un tee que solo tiene rating de varones (blanco: no está en la carta de DAMAS) no queda
  // medida con el de varones ni con el de la cancha: sin rating, sin diferencial.
  describe('rating al finalizar con el género del jugador (#1236)', () => {
    const hoyos = Array.from({ length: 18 }, (_, i) => i + 1)
    it('jugadora en blanco (solo de varones): sin rating, ni el de la cancha', async () => {
      cargar(false)
      expect(await fetchRatingsDelTee(fakeSupabase() as never, 'v', 'blanco', hoyos, 'F')).toEqual({ slope: null, cr: null, nineHole: null })
    })
    it('varón o sin género en blanco: el de varones, como siempre', async () => {
      cargar(false)
      expect(await fetchRatingsDelTee(fakeSupabase() as never, 'v', 'blanco', hoyos, 'M')).toMatchObject({ cr: 70.1, slope: 127 })
      expect(await fetchRatingsDelTee(fakeSupabase() as never, 'v', 'blanco', hoyos)).toMatchObject({ cr: 70.1, slope: 127 })
    })
    it.each([true, false])('jugadora en rojo: sigue siendo el rojo de damas (%s)', async (conRojoM) => {
      cargar(conRojoM)
      expect(await fetchRatingsDelTee(fakeSupabase() as never, 'v', 'rojo', hoyos, 'F')).toMatchObject({ cr: 72.7, slope: 130 })
    })
    it('si no se pudo leer el género de los tees, lanza (no guarda con un rating que no es)', async () => {
      cargar(false)
      tablaQueFalla = 'course_tees'
      await expect(fetchRatingsDelTee(fakeSupabase() as never, 'v', 'blanco', hoyos, 'F')).rejects.toThrow()
    })
  })

  it.each([true, false])('importar / coach: jugadora o sin género → rojo de damas; varón → sin rating (%s)', async (conRojoM) => {
    cargar(conRojoM)
    expect(await resolveTeeRatingsForCourse(fakeSupabase(), 'v', 'rojo', 18, 'F')).toMatchObject({ cr: 72.7, slope: 130 })
    expect(await resolveTeeRatingsForCourse(fakeSupabase(), 'v', 'rojo', 18, null)).toMatchObject({ cr: 72.7, slope: 130 })
    expect(await resolveTeeRatingsForCourse(fakeSupabase(), 'v', 'rojo', 18, 'M')).toBeNull()
  })

  it('el asistente ofrece «rojo» de la carta de damas (deOtraCarta), nunca la fila rojo/M', async () => {
    const tees = await fetchTeesDeCancha('v')
    expect(tees.map((t) => [t.nombre, t.rating, t.deOtraCarta ?? false])).toEqual([
      ['azul', 71.9, false],
      ['blanco', 70.1, false],
      ['rojo', 72.7, true],
    ])
  })
})

describe('lo que no es rojo de varones no cambia', () => {
  it('azul en la ficha VARONES: su propio rating, sin leer la carta hermana', async () => {
    const cd = await resolverCourseData(fakeSupabase(), 'v', 'azul', 18, 72, null)
    expect(cd).toMatchObject({ courseRating: 71.9, slope: 132 })
    expect(consultas).not.toContain('course_tees:club')
  })

  it('rojo en la ficha DAMAS: su propio rojo, sin leer la carta hermana', async () => {
    expect((await teeDeLaFichaPorNombre(fakeSupabase(), 'd', 'rojo')).data).toMatchObject({ id: 'd-rojo' })
    expect(consultas).not.toContain('course_tees:club')
    const tees = await fetchTeesDeCancha('d')
    expect(tees.map((t) => t.nombre)).toEqual(['azul', 'rojo'])
    expect(tees.some((t) => t.deOtraCarta)).toBe(false)
  })

  it('ficha sin género con un rojo/M y sin carta de damas: no se ofrece ni se mide con él (cae a la cancha)', async () => {
    tablas.course_tees.push(tee('s-azul', 's', 'azul', 'M', 71, 125, 6000), tee('s-rojo', 's', 'rojo', 'M', 66, 112, 5000))
    expect((await fetchTeesDeCancha('s')).map((t) => t.nombre)).toEqual(['azul'])
    expect(await resolverCourseData(fakeSupabase(), 's', 'rojo', 18, 72, null)).toMatchObject({ courseRating: 70, slope: 120 })
  })

  it('ficha sin género con rojo sin género: se ofrece y se usa tal cual', async () => {
    tablas.course_tees.push(tee('s-azul', 's', 'azul', 'M', 71, 125, 6000), tee('s-rojo', 's', 'rojo', null, 69, 118, 5000))
    expect((await fetchTeesDeCancha('s')).map((t) => [t.nombre, t.deOtraCarta ?? false])).toEqual([['azul', false], ['rojo', false]])
    expect(await resolverCourseData(fakeSupabase(), 's', 'rojo', 18, 72, null)).toMatchObject({ courseRating: 69, slope: 118 })
  })
})

// Rescate #918 (dead-end hunter 29-nov): fuera del rojo la búsqueda por prefijo tomaba la primera fila que devolviera
// la base. Caso real en prod: una ficha con «green» (M, slope 128) y «green-damas» (F, 130); «green» podía medirse con
// el slope de damas. Se elige igual que el rojo: el nombre exacto y, si no hay, el primero por nombre.
describe('un tee que no es rojo: el nombre exacto, no el primero que empieza igual', () => {
  it('green con green-damas antes en la tabla: green', async () => {
    tablas.course_tees.unshift(tee('v-green-damas', 'v', 'green-damas', 'F', 73.1, 130, 5600), tee('v-green', 'v', 'green', 'M', 70.4, 128, 5900))
    expect((await teeDeLaFichaPorNombre(fakeSupabase(), 'v', 'green')).data).toMatchObject({ id: 'v-green', slope: 128 })
    expect((await teeDeLaFichaPorNombre(fakeSupabase(), 'v', 'Green-Damas')).data).toMatchObject({ id: 'v-green-damas' })
    expect(await resolverCourseData(fakeSupabase(), 'v', 'green', 18, 72, null)).toMatchObject({ courseRating: 70.4, slope: 128 })
  })
  it('sin el nombre exacto, el primero por nombre (determinista) y sin ninguno, null', async () => {
    tablas.course_tees.unshift(tee('v-ng2', 'v', 'negro - b', 'M', 74, 135, 6600), tee('v-ng1', 'v', 'negro - a', 'M', 73, 134, 6500))
    expect((await teeDeLaFichaPorNombre(fakeSupabase(), 'v', 'negro')).data).toMatchObject({ id: 'v-ng1' })
    expect((await teeDeLaFichaPorNombre(fakeSupabase(), 'v', 'dorado')).data).toBeNull()
  })
})

describe('teesConRojoDeDamas (pura)', () => {
  const t = (nombre: string, genero: string | null, yardaje_total: number | null) => ({ nombre, genero, yardaje_total })
  it('inserta el rojo de damas por yardaje y conserva el orden propio', () => {
    const r = teesConRojoDeDamas([t('negras', 'M', null), t('azul', 'M', 6300), t('rojo', 'M', 5200), t('verde', 'M', 4000)], [t('azul', 'F', 6300), t('rojo', 'F', 5200)])
    expect(r.map((x) => [x.nombre, x.genero])).toEqual([['negras', 'M'], ['azul', 'M'], ['rojo', 'F'], ['verde', 'M']])
  })
  it('sin yardaje, el rojo de damas va al final; sin rojo en la hermana, nada se agrega', () => {
    expect(teesConRojoDeDamas([t('azul', 'M', 6300)], [t('rojo', 'F', null)]).map((x) => x.nombre)).toEqual(['azul', 'rojo'])
    expect(teesConRojoDeDamas([t('azul', 'M', 6300), t('rojo', 'M', 5000)], [t('azul', 'F', 6300)]).map((x) => x.nombre)).toEqual(['azul'])
  })
  it('con rojo propio (de damas o sin género) no se mira la hermana', () => {
    expect(teesConRojoDeDamas([t('rojo', null, 5000)], [t('rojo', 'F', 5200)])).toEqual([t('rojo', null, 5000)])
  })
})

describe('fetchSetupDeCancha: los tees genéricos son solo para una cancha sin tees', () => {
  it('si falla la lectura de los tees, lanza (la pantalla ofrece Reintentar) en vez de entregar una lista vacía', async () => {
    tablaQueFalla = 'course_tees'
    await expect(fetchSetupDeCancha(VARONES.id)).rejects.toBeTruthy()
  })

  it('si falla solo la carta de damas, llegan los tees propios y queda dicho que el rojo no se leyó', async () => {
    cargar(false)
    // La cancha y sus tees llegan; buscar la carta hermana (la única lectura de `courses` por club) no.
    clubQueFalla = true
    const setup = await fetchSetupDeCancha(VARONES.id)
    expect(setup.tees.map(t => t.nombre)).toEqual(['azul', 'blanco'])
    expect(setup.rojoSinLeer).toBe(true)
    clubQueFalla = false
    const sano = await fetchSetupDeCancha(VARONES.id)
    expect(sano.tees.map(t => t.nombre)).toContain('rojo')
    expect('rojoSinLeer' in sano).toBe(false)
  })

  it('una cancha que de verdad no publica tees entrega la lista vacía (el asistente cae a los genéricos)', async () => {
    const setup = await fetchSetupDeCancha(SIN_GENERO.id)
    expect(setup.tees).toEqual([])
  })
})
