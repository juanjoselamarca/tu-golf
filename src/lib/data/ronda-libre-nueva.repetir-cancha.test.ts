import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { CanchaCanonica, CanchaVigente } from './courses'

const base = vi.hoisted(() => ({ tablas: {} as Record<string, { data: unknown; error: unknown }>, vigentes: null as unknown, genero: null as string | null, leidas: [] as string[] }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/courses', () => ({ canchaCanonica: async () => base.vigentes }))
vi.mock('@/lib/data/perfil', () => ({ leerGeneroDelPerfil: async () => base.genero }))
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    from: (tabla: string) => {
      base.leidas.push(tabla)
      // Filtra de verdad por las columnas que traen las filas: la ficha de varones y la de damas no comparten tees ni hoyos.
      let { data } = base.tablas[tabla]
      const filtrar = (columna: string, valores: unknown[]) => {
        if (Array.isArray(data)) data = data.filter(f => !(columna in f) || valores.includes(f[columna]))
        return consulta
      }
      const consulta: Record<string, unknown> = {
        then: (ok: (r: unknown) => unknown) => Promise.resolve({ ...base.tablas[tabla], data }).then(ok),
        eq: (c: string, v: unknown) => filtrar(c, [v]), in: (c: string, v: unknown[]) => filtrar(c, v),
      }
      for (const m of ['select', 'order', 'limit']) consulta[m] = () => consulta
      return consulta
    },
  }),
}))
import { courseIdParaRepetir, fetchRondasRecientes } from './ronda-libre-nueva'

// «Repetir ronda» sobre una cancha archivada (LB-21): la manual de Los Leones redirige a la VARONES FedeGolf.
const ficha = (id: string, nombre: string): CanchaVigente => ({ id, nombre, par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 30 })
const V = ficha('c-v', 'C.G. Los Leones - Los Leones (VARONES)')
const D = ficha('c-d', 'C.G. Los Leones - Los Leones (DAMAS)')
const vigentes = new Map<string, CanchaCanonica>([
  ['c-manual', { canonica: V, hermana: D, redirigida: true }],
  ['c-v', { canonica: V, hermana: D, redirigida: false }],
  ['c-d', { canonica: D, hermana: V, redirigida: false }],
  ['c-otra', { canonica: ficha('c-otra', 'Club de Golf Otra'), hermana: null, redirigida: false }],
])

describe('courseIdParaRepetir', () => {
  it('una cancha vigente se repite tal cual (también la DAMAS que eligió un varón: es su elección)', () => {
    expect(courseIdParaRepetir('c-v', vigentes, 'F')).toBe('c-v')
    expect(courseIdParaRepetir('c-d', vigentes, 'M')).toBe('c-d')
    expect(courseIdParaRepetir('c-otra', vigentes, null)).toBe('c-otra')
  })

  it('la manual archivada va a la VARONES; a la DAMAS si la creadora es mujer', () => {
    expect(courseIdParaRepetir('c-manual', vigentes, null)).toBe('c-v')
    expect(courseIdParaRepetir('c-manual', vigentes, 'M')).toBe('c-v')
    expect(courseIdParaRepetir('c-manual', vigentes, 'F')).toBe('c-d')
  })

  it('una ficha sin destino vigente deja la ronda por nombre (null)', () => {
    expect(courseIdParaRepetir('c-borrada', vigentes, 'M')).toBeNull()
  })

  it('sin cancha, o con la base caída, nada cambia', () => {
    expect(courseIdParaRepetir(null, vigentes, 'M')).toBeNull()
    expect(courseIdParaRepetir('c-manual', null, 'F')).toBe('c-manual')
  })
})

// Decide `leerCartaDeVarones`, la misma que la pantalla. En El Alba y Papudo (otro par) o Iquique y Barquito Chanaral (sin hoyos) la de
// varones no sirve: repetir entrega la carta en que se jugó, que en gross se crea tal cual.
describe('repetir una ronda en una carta que solo publica el Rojo de damas', () => {
  const DE_VARONES = ficha('a-v', 'C.G. La Posada (VARONES)')
  const DE_DAMAS = ficha('a-d', 'C.G. La Posada (DAMAS)')
  const hoyosDe = (course_id: string) => Array.from({ length: 18 }, (_, i) => ({ course_id, numero: i + 1, par: 4 }))
  const rondaEn = (course_id: string, generoDelRival: string | null) => {
    base.tablas = {
      rondas_libres: { data: [{
        course_name: 'C.G. La Posada (DAMAS)', course_id, tees: 'rojo', holes: 18, formato_juego: 'stroke_play', modo_juego: 'neto', fecha: '2026-12-20', ficha: null, ronda_equipos: [],
        ronda_libre_jugadores: [{ nombre: 'Ana', user_id: 'u1', handicap: 20, tees: 'rojo' }, { nombre: 'Nico', user_id: 'u2', handicap: 9, tees: null }],
      }], error: null },
      profiles: { data: [{ id: 'u2', genero: generoDelRival }], error: null },
      course_tees: { data: [
        { course_id: 'a-d', nombre: 'rojo', genero: 'F', rating: 70, slope: 120 },
        { course_id: 'a-v', nombre: 'blanco', genero: 'M', rating: 69, slope: 125 },
      ], error: null },
      course_holes: { data: [...hoyosDe('a-d'), ...hoyosDe('a-v')], error: null },
    }
  }
  const conFichas = (damas: CanchaVigente, varones: CanchaVigente) => {
    base.vigentes = new Map<string, CanchaCanonica>([
      ['a-d', { canonica: damas, hermana: varones, redirigida: false }], ['a-vieja', { canonica: varones, hermana: damas, redirigida: true }],
    ])
  }
  const repetir = async () => (await fetchRondasRecientes('u1'))![0]
  beforeEach(() => {
    base.genero = 'F'
    base.leidas = []
    conFichas(DE_DAMAS, DE_VARONES)
  })

  it.each(['a-d', 'a-vieja'])('con un varón conocido entrega la ficha de varones, si sirve (%s)', async id => {
    rondaEn(id, 'M')
    expect(await repetir()).toMatchObject({ course_id: 'a-v', course_id_guardado: id, course_name: 'C.G. La Posada' })
  })
  it.each(['a-d', 'a-vieja'])('con otro par (El Alba, Papudo) queda la de damas (%s)', async id => {
    rondaEn(id, 'M')
    conFichas({ ...DE_DAMAS, par_total: 73 }, DE_VARONES)
    expect(await repetir()).toMatchObject({ course_id: 'a-d', course_name: 'C.G. La Posada (DAMAS)' })
  })
  it.each([
    ['la de varones', ['a-d']], ['ninguna de las dos', []],
  ])('sin hoyos (Iquique, Barquito Chanaral) queda la de damas: %s', async (_, conHoyos) => {
    rondaEn('a-d', 'M')
    base.tablas.course_holes = { data: conHoyos.flatMap(hoyosDe), error: null }
    expect(await repetir()).toMatchObject({ course_id: 'a-d', course_name: 'C.G. La Posada (DAMAS)' })
  })
  it('también si el varón es quien la creó', async () => {
    rondaEn('a-d', null)
    base.genero = 'M'
    expect(await repetir()).toMatchObject({ course_id: 'a-v' })
  })
  it('sin varón conocido queda su carta, sin leer nada de más', async () => {
    rondaEn('a-d', null)
    expect(await repetir()).toMatchObject({ course_id: 'a-d', course_name: 'C.G. La Posada (DAMAS)' })
    expect(base.leidas).toEqual(['rondas_libres', 'profiles'])
  })
  it('en una cancha normal tampoco, aunque juegue un varón', async () => {
    rondaEn('a-v', 'M')
    base.vigentes = new Map([['a-v', { canonica: DE_VARONES, hermana: DE_DAMAS, redirigida: false }]])
    expect(await repetir()).toMatchObject({ course_id: 'a-v' })
    expect(base.leidas).toEqual(['rondas_libres', 'profiles'])
  })
  it('queda como estaba si la carta tiene tees de varones, si hay más de una hermana o si los tees no se pudieron leer', async () => {
    rondaEn('a-d', 'M')
    base.tablas.course_tees = { data: [{ course_id: 'a-d', nombre: 'rojo', genero: 'F' }, { course_id: 'a-d', nombre: 'blanco', genero: null }], error: null }
    expect(await repetir()).toMatchObject({ course_id: 'a-d' })
    base.tablas.course_tees = { data: null, error: { message: 'timeout' } }
    expect(await repetir()).toMatchObject({ course_id: 'a-d' })
    rondaEn('a-d', 'M')
    base.vigentes = new Map([['a-d', { canonica: DE_DAMAS, hermana: DE_VARONES, hermanaAmbigua: true, redirigida: false }]])
    expect(await repetir()).toMatchObject({ course_id: 'a-d' })
  })
})
