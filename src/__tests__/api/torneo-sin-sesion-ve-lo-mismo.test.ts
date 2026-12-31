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
/** Tabla → número (desde 1) de la ÚNICA consulta a esa tabla que cae: aísla una lectura entre varias de la misma tabla. */
let soloEnConsulta: Record<string, number> = {}
const TIMEOUT = { code: '57014', message: 'canceling statement due to statement timeout' }

function fake() {
  return {
    from(tabla: string) {
      consultasAnon.push(tabla)
      const n = consultasAnon.filter((t) => t === tabla).length
      const cae = errores[tabla] ?? (soloEnConsulta[tabla] === n ? TIMEOUT : undefined)
      const res = (): Res => (cae ? { data: null, error: cae } : { data: tablas[tabla] ?? null, error: null })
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
// El camino legacy completa el nombre del perfil con el lector de servicio (el embed anónimo llega null).
vi.mock('@/lib/data/nombres-de-perfil', () => ({
  nombresDePerfil: async (ids: readonly string[]) => new Map(ids.filter((id) => id === 'u-ana').map((id) => [id, 'Ana'] as [string, string])),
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

/**
 * Torneo LEGACY (sin rondas de grupo): el tablero sale de `players` + `rounds`/`hole_scores` y el HCP de inscripción.
 * Los mismos datos que `armarTorneo` (Ana con cuenta, Invitada sin cuenta), sin `tournament_groups` con tarjeta.
 */
function armarTorneoLegacy(modo: ModoJuego, rondas = 1) {
  armarTorneo('stroke_play', modo, 18)
  const t = tablas.tournaments as Record<string, unknown>
  const ronda = (gross: number) => [{ id: `r-${gross}`, status: 'in_progress', total_gross: null, total_net: null, total_points: null,
    round_number: 1, hole_scores: Array.from({ length: 5 }, (_, i) => ({ hole_number: i + 1, gross_score: gross })) }]
  const categoria = { name: 'General', default_tee_color: null, gender: null }
  tablas = {
    tournaments: { ...t, tournament_groups: [], total_rounds: rondas },
    // Ronda 2 en otra cancha: su contexto propio sale de `fetchRoundContexts`.
    tournament_rounds: rondas > 1 ? [{ round_number: 2, course_id: 'cancha-2', hole_count: 18, date: null }] : [],
    course_holes: tablas.course_holes,
    course_tees: [],
    courses: null,
    tournament_groups: [],
    players: [
      { id: 'p-ana', category_id: 'c1', user_id: 'u-ana', status: 'active', status_reason: null, player_name: 'Ana', handicap_at_registration: 12,
        tee_id: null, genero: null, profiles: null, categories: categoria, rounds: ronda(5) },
      { id: 'p-inv', category_id: 'c1', user_id: null, status: 'active', status_reason: null, player_name: 'Invitada', handicap_at_registration: 14,
        tee_id: null, genero: null, profiles: null, categories: categoria, rounds: ronda(4) },
    ],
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
  soloEnConsulta = {}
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
      errores = { [tabla]: TIMEOUT }
      // Un slug por caso: la ruta avisa una caída una vez por torneo e instancia (P2-6) y acá se mira el aviso.
      const slug = `caida-${tabla.replace(/_/g, '-')}-${formato.replace(/_/g, '-')}`
      const res = await getLive(new Request(`http://localhost/api/torneo/${slug}/live`), { params: Promise.resolve({ slug }) })
      expect(res.status).toBe(503)
      expect(res.headers.get('Cache-Control')).toBe('private, no-store')
      expect(consultasAnon, 'la lectura caída se pidió').toContain(tabla)
      expect(captureError).toHaveBeenCalled()
    })
  }

  // Fable vuelta 2: la rama legacy no tenía cobertura. Mismo invariante y misma prueba de que el caso discrimina.
  for (const modo of MODOS) it(`legacy stroke_play ${modo}: /live (sin sesión) = /neto (con sesión), entero y sin degradar`, async () => {
    armarTorneoLegacy(modo)
    const anonimo = await pedir(getLive, 'live')
    const conSesion = await pedir(getNeto, 'neto')
    expect(anonimo).toEqual(conSesion)
    expect(anonimo.tournament.caminoRondaLibre).toBe(false)
    expect(anonimo.players.map((p) => p.name).sort()).toEqual(['Ana', 'Invitada'])
    esperarTableroCompleto(anonimo, 'stroke_play', modo)
    if (modo === 'neto') expect(anonimo.players.map((p) => p.net_total)).not.toEqual(anonimo.players.map((p) => p.gross_total))
    expect(clavesCrudas(anonimo)).toEqual([])
    expect(captureError, 'el tablero se armó entero, sin degradar').not.toHaveBeenCalled()
  })

  // Cada caso hace caer UNA sola consulta: con la tabla entera caída otra lectura (el pie de WD/DQ, los hoyos de la
  // ronda 1) ya daba 503 y el caso no probaría la lectura que nombra.
  const LECTURAS_LEGACY = {
    // 1ª de players: la del tablero (`fetchLegacyPlayers`); la 2ª es la del pie de WD/DQ.
    'los jugadores': { tabla: 'players', consulta: 1, rondas: 1 },
    'el pie de WD/DQ': { tabla: 'players', consulta: 2, rondas: 1 },
    // 2ª de course_holes: la de la ronda 2 en otra cancha (`fetchRoundContexts`); la 1ª es la de la ronda 1.
    'los hoyos de la ronda 2 en otra cancha': { tabla: 'course_holes', consulta: 2, rondas: 2 },
  } as const
  for (const [lectura, { tabla, consulta, rondas }] of Object.entries(LECTURAS_LEGACY)) {
    it(`legacy neto con ${lectura} caídos: /live responde 503 sin caché, nunca un 200 cacheable`, async () => {
      armarTorneoLegacy('neto', rondas)
      soloEnConsulta = { [tabla]: consulta }
      const res = await getLive(new Request('http://localhost/api/torneo/copa-qa/live'), { params: Promise.resolve({ slug: 'copa-qa' }) })
      expect(res.status).toBe(503)
      expect(res.headers.get('Cache-Control')).toBe('private, no-store')
      expect(consultasAnon.filter((t) => t === tabla).length, 'la lectura caída se pidió').toBeGreaterThanOrEqual(consulta)
    })
  }

  it('legacy neto a dos canchas, todo sano: 200 (el caso de la ronda 2 caída discrimina)', async () => {
    armarTorneoLegacy('neto', 2)
    const res = await getLive(new Request('http://localhost/api/torneo/copa-qa/live'), { params: Promise.resolve({ slug: 'copa-qa' }) })
    expect(res.status).toBe(200)
    expect(consultasAnon.filter((t) => t === 'course_holes').length, 'lee los hoyos de las dos canchas').toBe(2)
    expect(captureError).not.toHaveBeenCalled()
  })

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
