/**
 * GET /api/ronda-libre/[codigo]/live — reemplazo de Supabase Realtime para los
 * espectadores (incidente Los Leones 04-oct-2026). Contrato:
 * - cacheable en el CDN (misma respuesta para todos: cliente anónimo, sin cookies);
 * - sólo las claves que la vista ya mostraba; el índice crudo del perfil no viaja (solo sus derivados, 28-dic);
 * - errores de la base NUNCA al CDN.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

type Tablas = Record<string, { data: unknown; error?: unknown }>
let tablasAnon: Tablas = {}
let tablasAdmin: Tablas = {}
const consultasAnon: string[] = []
const consultasAdmin: string[] = []

function fake(tablas: () => Tablas, consultas: string[]) {
  const builder = (res: { data: unknown; error: unknown }): unknown => {
    const b: unknown = new Proxy({}, {
      get(_t, k) {
        if (k === 'then') return (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(res).then(ok, ko)
        if (k === 'single' || k === 'maybeSingle') return async () => res
        return () => b
      },
    })
    return b
  }
  return {
    from(tabla: string) {
      consultas.push(tabla)
      const t = tablas()[tabla]
      return builder({ data: t?.data ?? null, error: t?.error ?? null })
    },
  }
}

const createAnonClient = vi.fn(() => fake(() => tablasAnon, consultasAnon))
const createAdminClient = vi.fn(() => fake(() => tablasAdmin, consultasAdmin))
vi.mock('@/utils/supabase/anon', () => ({ createAnonClient: () => createAnonClient() }))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => createAdminClient() }))
vi.mock('@/utils/supabase/server', () => ({ createClient: () => { throw new Error('la ruta pública no puede leer la sesión') } }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
vi.mock('@/golf/core/course-handicap', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/golf/core/course-handicap')>()
  return { ...real, resolverCourseData: vi.fn(async () => null) }
})

import { GET } from '@/app/api/ronda-libre/[codigo]/live/route'

const INDICE_PRIVADO = 23.7
const RONDA = {
  id: 'r1', codigo: 'ABC123', course_name: 'Los Leones', course_id: null, tees: 'azul', holes: 18, hoyo_inicio: 1,
  fecha: '2026-10-08', estado: 'en_curso', modo_juego: 'neto', formato_juego: 'stroke_play', admin_mode: false,
  admin_user_id: null, creador_id: 'u1', recorridos: null,
  ronda_libre_jugadores: [
    { id: 'j1', nombre: 'Ana', user_id: 'u1', scores: { 1: 4 }, handicap: null, tees: null },
    { id: 'j2', nombre: 'Bea', user_id: null, scores: { 1: 5 }, handicap: 12, tees: null },
  ],
}

const pedir = (codigo = 'ABC123', query = '') =>
  GET(new Request(`http://localhost/api/ronda-libre/${codigo}/live${query}`), { params: Promise.resolve({ codigo }) })

beforeEach(() => {
  vi.clearAllMocks()
  consultasAnon.length = 0
  consultasAdmin.length = 0
  tablasAnon = { rondas_libres: { data: RONDA } }
  tablasAdmin = { profiles: { data: [{ id: 'u1', indice: INDICE_PRIVADO }] } }
})

describe('GET /api/ronda-libre/[codigo]/live', () => {
  it('200 cacheable en el CDN, con sólo las claves de la vista en vivo', async () => {
    const res = await pedir()
    expect(res.status).toBe(200)
    // Cache en el CDN; el navegador NO aplica stale-while-revalidate (si no, cada poll muestra la respuesta anterior).
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe('max-age=10, stale-while-revalidate=30')
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate')
    const texto = await res.text()
    const json = JSON.parse(texto)
    expect(Object.keys(json).sort()).toEqual(
      ['courseHcpCompletoMap', 'courseHcpMap', 'displayHcpMap', 'equipos', 'parMap', 'ronda', 'siMap', 'sinIndice', 'vista'],
    )
    expect(json.ronda.codigo).toBe('ABC123')
    // Ronda de 18: no pregunta por el torneo (la escala del HCP visible solo se decide en una de 9).
    expect(consultasAnon).not.toContain('tournament_groups')
  })

  // Tarjeta de copa: sus jugadores llevan el hándicap de la inscripción (`filaDeHandicapDeTorneo`).
  const TARJETA_DE_COPA = {
    ...RONDA, holes: 9, hoyo_inicio: 10, formato_juego: 'scramble',
    ronda_libre_jugadores: RONDA.ronda_libre_jugadores.map(j => ({ ...j, handicap_de_inscripcion: true })),
  }

  it('ronda libre suelta con forma de copa (scramble neto de 9, sin inscripción): una sola lectura del torneo y va al CDN', async () => {
    tablasAnon = { rondas_libres: { data: { ...RONDA, holes: 9, hoyo_inicio: 10, formato_juego: 'scramble' } } }
    const res = await pedir()
    expect(res.status).toBe(200)
    // La escala del HCP visible pregunta al grupo; el neto no necesita el torneo (es el del motor, por SI).
    expect(consultasAnon.filter((t) => t === 'tournament_groups')).toHaveLength(1)
    expect(res.headers.get('Cache-Control')).not.toContain('no-store')
  })

  it('tarjeta de copa: si la lectura del torneo falla (p. ej. 42501), 200 y sin CDN; nunca 503', async () => {
    tablasAnon = { rondas_libres: { data: { ...TARJETA_DE_COPA, id: 'r-falla-1' } }, tournament_groups: { data: null, error: { code: '42501' } } }
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(JSON.parse(await res.text()).ronda.codigo).toBe('ABC123')
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBeNull()
  })

  // Fable #1031: una tarjeta de 9 lee del torneo la escala del HCP visible. Si esa
  // lectura falla de forma permanente, 200 con el HCP a 18 y SIN CDN (un visor nuevo no queda ~40 s con el de 18).
  it('tarjeta de match play de 9 con la escala del HCP sin leer (42501): 200 y sin CDN', async () => {
    tablasAnon = {
      rondas_libres: { data: { ...TARJETA_DE_COPA, id: 'r-escala-1', formato_juego: 'match_play', hoyo_inicio: 1 } },
      tournament_groups: { data: null, error: { code: '42501' } },
    }
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBeNull()
  })

  // Decisión de Juanjo (28-dic): el espectador sin cuenta ve todo. El índice de quien no lo fijó en la tarjeta se lee
  // con el servicio (`indicesDePerfil`, solo `id, indice`), entra al cálculo y no viaja: solo sus derivados.
  it('el índice del perfil se lee con el servicio, nunca con el cliente anónimo; viajan sus derivados, no el índice', async () => {
    tablasAnon = { rondas_libres: { data: { ...RONDA, modo_juego: 'gross' } } }
    const res = await pedir()
    const texto = await res.text()
    const json = JSON.parse(texto)
    expect(createAdminClient).toHaveBeenCalled()
    expect(consultasAdmin).toEqual(['profiles'])
    expect(consultasAnon).not.toContain('profiles')
    expect(json.sinIndice).toEqual([])
    expect(json.courseHcpMap.j1).toBe(Math.round(INDICE_PRIVADO)) // puntúa con su índice, nunca 0
    expect(json.courseHcpMap.j2).toBe(12) // índice de la tarjeta
    expect(texto).not.toContain(String(INDICE_PRIVADO))
    expect(texto).not.toContain('"indice"')
  })

  it('la lectura del índice del perfil falla → 503 no-store, nunca un índice 0 en el CDN', async () => {
    tablasAdmin = { profiles: { data: null, error: { code: '57014', message: 'statement timeout' } } }
    const res = await pedir()
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBeNull()
  })

  it('ronda NETO: la respuesta pública lleva el neto completo (lo que puntúa, el HCP de la columna, el de la tarjeta) y va al CDN', async () => {
    tablasAnon = { rondas_libres: { data: RONDA } } // RONDA es modo neto; Bea (invitada) tiene handicap 12 en la tarjeta
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe('max-age=10, stale-while-revalidate=30')
    const texto = await res.text()
    const json = JSON.parse(texto)
    expect(json.vista).toMatchObject({ sinNeto: false, soloBruto: false, ocultaHandicap: false, modo: 'neto' })
    expect(json.courseHcpMap).toEqual({ j1: Math.round(INDICE_PRIVADO), j2: 12 })
    expect(Object.keys(json.displayHcpMap).sort()).toEqual(['j1', 'j2'])
    expect(json.sinIndice).toEqual([])
    expect(json.ronda.ronda_libre_jugadores.map((j: { handicap: unknown }) => j.handicap)).toEqual([null, 12])
    expect(texto).not.toContain(String(INDICE_PRIVADO))
  })

  // Juanjo 8-dic «Neto en copas» y 28-dic: la tarjeta de un match de un torneo (Ryder) le muestra al anónimo lo mismo
  // que a un visor con sesión. La respuesta es la misma para todo visor y queda en el CDN.
  it('tarjeta de un match de torneo (copa): neto a la vista, con lo que puntúa y el HCP de cada uno; cacheable', async () => {
    const MATCH = {
      ...RONDA, holes: 9, formato_juego: 'match_play',
      ronda_libre_jugadores: [
        { id: 'j1', nombre: 'Ana', user_id: 'u1', scores: { 1: 4 }, handicap: 15.3, handicap_de_inscripcion: true, tees: null },
        { id: 'j2', nombre: 'Bea', user_id: null, scores: { 1: 5 }, handicap: 12.4, handicap_de_inscripcion: true, tees: null },
      ],
    }
    tablasAnon = { rondas_libres: { data: MATCH }, tournament_groups: { data: [] } }
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe('max-age=10, stale-while-revalidate=30')
    const json = JSON.parse(await res.text())
    expect(json.vista).toMatchObject({ sinNeto: false, soloBruto: false, ocultaHandicap: false, modo: 'neto', formato: 'match_play' })
    expect(Object.keys(json.courseHcpMap).sort()).toEqual(['j1', 'j2']) // los dos puntúan con su inscripción
    expect(json.sinIndice).toEqual([])
    expect(Object.keys(json.displayHcpMap).sort()).toEqual(['j1', 'j2'])
    expect(json.ronda.ronda_libre_jugadores.map((j: { handicap: unknown }) => j.handicap)).toEqual([15.3, 12.4])
    // La inscripción no necesita perfil: no se consulta.
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('ronda GROSS: el handicap de la tarjeta y el CH derivado viajan; vista completa', async () => {
    tablasAnon = { rondas_libres: { data: { ...RONDA, modo_juego: 'gross' } } }
    const json = await (await pedir()).json()
    expect(json.vista).toMatchObject({ sinNeto: false, soloBruto: false })
    expect(json.courseHcpMap.j2).toBe(12)
    expect(json.ronda.ronda_libre_jugadores[1].handicap).toBe(12)
  })

  it('un query string (?x=random saltaría el CDN) → 400 sin consultar la base', async () => {
    const res = await pedir('ABC123', '?x=123')
    expect(res.status).toBe(400)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(createAnonClient).not.toHaveBeenCalled()
  })

  it('sin jugadores que necesiten índice, ni se crea el cliente service role', async () => {
    tablasAnon = { rondas_libres: { data: { ...RONDA, ronda_libre_jugadores: [RONDA.ronda_libre_jugadores[1]] } } }
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('código inexistente → 404 (cache corto, sin stale)', async () => {
    tablasAnon = { rondas_libres: { data: null, error: { code: 'PGRST116' } } }
    const res = await pedir('NOPE99')
    expect(res.status).toBe(404)
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe('max-age=10')
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate')
  })

  it('código con forma inválida → 404 sin consultar la base', async () => {
    const res = await pedir('a b;drop')
    expect(res.status).toBe(404)
    expect(createAnonClient).not.toHaveBeenCalled()
  })

  it('base caída (statement timeout) → 503 y NUNCA al CDN', async () => {
    tablasAnon = { rondas_libres: { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } } }
    const res = await pedir()
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBeNull()
  })
})
