/**
 * Invariante (decisión de Juanjo, 28-dic-2026): el espectador SIN cuenta de un torneo ve exactamente lo que ve un visor
 * con sesión que no juega. `/api/torneo/[slug]/live` (anónimo, en el CDN) y `/api/torneo/[slug]/neto` (con sesión, la
 * torre de control) devuelven el MISMO tablero en cada formato, modo y largo; la vista es la de con sesión; y solo
 * viajan derivados (el HCP de cada uno), nunca la columna del índice ni columnas del perfil.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { vistaPublica } from '@/lib/data/tournaments/vista-publica'
import type { ModoJuego, FormatoJuego } from '@/golf/core/rules'

type Res = { data: unknown; error: unknown }
const consultasAnon: string[] = []
let tablas: Record<string, unknown> = {}
/** Tabla → error de PostgREST con que responde (una lectura caída). */
let errores: Record<string, { code: string; message: string }> = {}

function fake() {
  return {
    from(tabla: string) {
      consultasAnon.push(tabla)
      const res = (): Res => (errores[tabla] ? { data: null, error: errores[tabla] } : { data: tablas[tabla] ?? null, error: null })
      const b: unknown = new Proxy({}, {
        get(_t, k) {
          if (k === 'then') return (ok: (r: Res) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(res()).then(ok, ko)
          if (k === 'single' || k === 'maybeSingle') return async () => {
            const r = res()
            return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }
          }
          return () => b
        },
      })
      return b
    },
  }
}

vi.mock('@/utils/supabase/anon', () => ({ createAnonClient: () => fake() }))
vi.mock('@/lib/data/indices-de-perfil', () => ({
  indicesDePerfil: async (ids: readonly string[]) => new Map(ids.filter((id) => id === 'u-ana').map((id) => [id, INDICE_DE_PERFIL] as [string, number])),
}))
/** La sesión solo la lee `/neto`: si `/live` la leyera, el contador lo delata. */
const leeSesion = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => { leeSesion(); return { auth: { getClaims: async () => ({ data: { claims: { sub: 'u-visor' } }, error: null }) } } },
}))
vi.mock('next/cache', () => ({ unstable_cache: (fn: () => Promise<unknown>) => () => fn() }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
vi.mock('@/lib/data/tournaments/cruces-de-la-llave-servidor', () => ({ crucesDeLaLlaveDelTorneo: async () => [] }))

import { GET as getLive } from '@/app/api/torneo/[slug]/live/route'
import { GET as getNeto } from '@/app/api/torneo/[slug]/neto/route'

const INDICE_DE_PERFIL = 27.3
const pedir = async (ruta: typeof getLive, cual: 'live' | 'neto') => {
  const res = await ruta(new Request(`http://localhost/api/torneo/copa-qa/${cual}`), { params: Promise.resolve({ slug: 'copa-qa' }) })
  expect(res.status, cual).toBe(200)
  const { armadoEn: _armadoEn, ...json } = await res.json()
  return json as Record<string, unknown> & { tournament: Record<string, unknown>; players: Array<Record<string, unknown>> }
}

const FORMATOS = ['stroke_play', 'stableford', 'match_play', 'scramble', 'foursome', 'best_ball'] as const
const MODOS = ['gross', 'neto'] as const
const LARGOS = [9, 18] as const

function armarTorneo(formato: FormatoJuego, modo: ModoJuego, largo: number) {
  const golpes = (g: number) => Object.fromEntries(Array.from({ length: Math.min(largo, 5) }, (_, i) => [i + 1, g]))
  const jugadores = [
    { id: 'j-ana', nombre: 'Ana', user_id: 'u-ana', scores: golpes(5), handicap: null, handicap_de_inscripcion: false, tees: 'azul', ronda_id: 'rl1' },
    { id: 'j-inv', nombre: 'Invitada', user_id: null, scores: golpes(4), handicap: 14, handicap_de_inscripcion: false, tees: 'azul', ronda_id: 'rl1' },
  ]
  const grupo = { id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1', tournament_group_players: [
    { player_id: 'p-ana', jugador_ronda_id: 'j-ana' }, { player_id: 'p-inv', jugador_ronda_id: 'j-inv' },
  ] }
  const equipos = formato === 'scramble' || formato === 'foursome' || formato === 'best_ball'
    ? [{ id: 'e1', nombre: 'Los Tigres', handicap_equipo: null, scores: golpes(4), ronda_id: 'rl1',
        ronda_equipo_jugadores: [{ jugador_id: 'j-ana', orden: 0 }, { jugador_id: 'j-inv', orden: 1 }] }]
    : []
  // Match play: una copa de dos bandos (una categoría por bando), como el Ryder.
  const dosBandos = formato === 'match_play'
  tablas = {
    tournaments: {
      id: 't1', slug: 'copa-qa', name: 'Copa QA', format: formato, formato_juego: formato, modo_juego: modo,
      hole_count: largo, hoyo_inicio: 1, total_rounds: 1, status: 'in_progress', date_start: '2026-12-30', date_end: '2026-12-30',
      organizer_id: 'u-org', course_id: 'cancha-1', tees: 'azul', hcp_calc_mode: null, hcp_pct: null,
      courses: { nombre: 'QA', par_total: largo * 4 }, categories: dosBandos ? [{ id: 'c1', name: 'Junior' }, { id: 'c2', name: 'Senior' }] : [{ id: 'c1', name: 'General' }],
      tournament_groups: [grupo],
    },
    course_holes: Array.from({ length: largo }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 })),
    course_tees: [],
    courses: null,
    players: [
      { id: 'p-ana', category_id: 'c1', user_id: 'u-ana', status: 'active', status_reason: null, player_name: 'Ana', profiles: null },
      { id: 'p-inv', category_id: dosBandos ? 'c2' : 'c1', user_id: null, status: 'active', status_reason: null, player_name: 'Invitada', profiles: null },
    ],
    tournament_groups: [{ ...grupo, tournaments: { hole_count: largo, hoyo_inicio: 1, format: formato, formato_juego: formato } }],
    ronda_libre_jugadores: jugadores,
    rondas_libres: [{ id: 'rl1', codigo: 'QA1', course_name: 'QA', course_id: 'cancha-1', holes: largo, hoyo_inicio: 1, recorridos: null, tees: 'azul', estado: 'en_curso',
      modo_juego: modo, formato_juego: formato, ronda_libre_jugadores: jugadores }],
    ronda_equipos: equipos,
  }
}

/** Claves crudas que no viajan nunca: la columna del índice y las del perfil. */
const CRUDAS = /^(indice|profiles|user_id)$/
function clavesCrudas(raiz: unknown): string[] {
  const out: string[] = []
  const visitar = (v: unknown, ruta: string) => {
    if (Array.isArray(v)) { v.forEach((x, i) => visitar(x, `${ruta}[${i}]`)); return }
    if (!v || typeof v !== 'object') return
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (CRUDAS.test(k)) out.push(`${ruta}.${k}`)
      visitar(x, `${ruta}.${k}`)
    }
  }
  visitar(raiz, '$')
  return out
}

beforeEach(() => {
  vi.clearAllMocks()
  consultasAnon.length = 0
  errores = {}
})

type Tablero = Awaited<ReturnType<typeof pedir>>
/**
 * Lo que el tablero tiene que traer en cada formato y modo: sin esto la igualdad /live == /neto pasaría también con
 * dos tableros vacíos o los dos en bruto (los arma la misma función sobre el mismo fake).
 */
function esperarTableroCompleto(t: Tablero, formato: FormatoJuego, modo: ModoJuego) {
  const teams = (t.teams ?? []) as Array<Record<string, unknown>>
  if (formato === 'scramble' || formato === 'foursome' || formato === 'best_ball') {
    expect(teams.length, 'la tabla de equipos viaja').toBeGreaterThan(0)
    if (modo === 'neto') expect(teams[0].modo, 'el equipo en neto').toBe('neto')
    return
  }
  if (formato === 'match_play') {
    const copa = t.copa as { matches?: unknown[] } | undefined
    expect(copa, 'la copa viaja').toBeDefined()
    expect(copa!.matches?.length, 'con sus matches').toBeGreaterThan(0)
    // Match play neto: las filas individuales en gross (regla 3-dic); el neto viaja en el match.
    if (modo === 'neto') for (const p of t.players) expect(p.net_total, `${String(p.name)} sin neto en la fila`).toBeUndefined()
    return
  }
  expect(t.players.length).toBeGreaterThan(0)
  if (modo === 'neto') for (const p of t.players) {
    if (formato === 'stableford') expect(typeof p.points_total, `${String(p.name)} con puntos`).toBe('number')
    else expect(typeof p.net_total, `${String(p.name)} con neto`).toBe('number')
  }
}

describe('torneo: el espectador sin cuenta ve lo mismo que un visor con sesión que no juega', () => {
  for (const formato of FORMATOS) for (const modo of MODOS) for (const largo of LARGOS) {
    it(`${formato} ${modo} a ${largo} hoyos: /live (sin sesión) = /neto (con sesión), con la vista de con sesión`, async () => {
      armarTorneo(formato, modo, largo)
      const anonimo = await pedir(getLive, 'live')
      expect(leeSesion, '/live no lee la sesión').not.toHaveBeenCalled()
      const conSesion = await pedir(getNeto, 'neto')
      expect(leeSesion).toHaveBeenCalled()

      expect(anonimo).toEqual(conSesion)
      esperarTableroCompleto(anonimo, formato, modo)
      expect(anonimo.tournament.vista).toEqual(vistaPublica({ visorConSesion: true, caminoRondaLibre: true, modoJuego: modo, formatoJuego: formato }))
      expect(anonimo.tournament.modo).toBe(modo)
      expect(clavesCrudas(anonimo)).toEqual([])
      // Por valor, no solo por clave: el índice del perfil de Ana (con decimal, nunca un HCP mostrado) no viaja.
      expect(JSON.stringify(anonimo)).not.toContain(String(INDICE_DE_PERFIL))
      expect(captureError, 'el tablero se armó entero, sin degradar').not.toHaveBeenCalled()
      expect(consultasAnon, 'ninguna lectura de profiles con el cliente anónimo').not.toContain('profiles')
    })
  }

  // Fable (30-dic): una lectura degradada nunca sale cacheable. Sin ratings el CH caería a round(índice); sin hoyos, a
  // par 4 y SI = número; sin tarjetas, un tablero vacío. Todo eso quedaría ~40 s en el CDN y saldría por push.
  const LECTURAS = { ratings: 'course_tees', hoyos: 'course_holes', tarjetas: 'ronda_libre_jugadores' } as const
  for (const [lectura, tabla] of Object.entries(LECTURAS)) for (const formato of ['stroke_play', 'best_ball', 'match_play'] as const) {
    it(`${formato} neto con ${lectura} caídos: /live responde 503 sin caché, nunca un 200 cacheable`, async () => {
      armarTorneo(formato, 'neto', 18)
      errores = { [tabla]: { code: '57014', message: 'canceling statement due to statement timeout' } }
      const res = await getLive(new Request('http://localhost/api/torneo/copa-qa/live'), { params: Promise.resolve({ slug: 'copa-qa' }) })
      expect(res.status).toBe(503)
      expect(res.headers.get('Cache-Control')).toBe('private, no-store')
      expect(consultasAnon, 'la lectura caída se pidió').toContain(tabla)
      expect(captureError).toHaveBeenCalled()
    })
  }

  it('control: en un torneo neto individual el HCP del jugador con cuenta viaja (el caso discrimina)', async () => {
    armarTorneo('stroke_play', 'neto', 9)
    const anonimo = await pedir(getLive, 'live')
    const ana = anonimo.players.find((p) => p.name === 'Ana')!
    expect(typeof ana.handicap_index).toBe('number')
    expect(typeof ana.net_total).toBe('number')
    // El índice crudo entra al cálculo (el control del chequeo por valor): el HCP mostrado es otro número.
    expect(ana.handicap_index).not.toBe(INDICE_DE_PERFIL)
  })
})
