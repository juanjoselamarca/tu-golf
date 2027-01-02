import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

// --- mocks ---

const CREADOR_ID = '11111111-1111-4111-8111-111111111111'
const OTRO_USUARIO_ID = '22222222-2222-4222-8222-222222222222'
const FICHA_VARONES = '55555555-5555-4555-8555-555555555555'

type Llamada = { tabla: string; op: string; payload?: unknown; admin?: boolean }
let llamadas: Llamada[] = []
let fallaEquipos = false
let borradoVacio = false
/** Código con que falla el INSERT de jugadores cuando alguna fila trae `perfil_sugerido_id`. */
let fallaInsertConSugerencia: string | null = null
/** Código con que falla el INSERT de jugadores cuando NINGUNA fila trae `perfil_sugerido_id` (el reintento). */
let fallaInsertSinSugerencia: string | null = null
/** La base todavía sin las columnas del HCP a mano (20261230120000): el INSERT que las nombra falla con PGRST204. */
let baseSinHcpAMano = false
/** Ids que "devuelve la base" en el INSERT de jugadores (null = los de cada fila). */
let idsDevueltos: string[] | null = null
/** Skins: el UPDATE del congelado (service_role) falla. */
let fallaCongelado = false
let adminRevienta = false
/** Tees de la carta hermana (DAMAS) de una ficha VARONES sin tees propios. null = la base no devuelve nada. */
let teesDeLaHermana: string[] | null = null
/** Los tees que publica la ficha de la ronda (freno del neto sin tee). null = no responde nada. */
let teesPublicados: string[] | 'lanza' | null = null

/** Builder encadenable y "thenable" como el de PostgREST que registra cada escritura. */
function builder(tabla: string, admin = false) {
  let op = 'select'
  let payload: unknown
  let columnas = ''
  const resultado = () => {
    if (tabla === 'rondas_libres' && op === 'insert') return { data: { id: 'ronda-1' }, error: null }
    if (teesPublicados && tabla === 'course_tees' && op === 'select' && columnas === 'nombre') {
      return teesPublicados === 'lanza' ? { data: null, error: { message: 'timeout' } } : { data: teesPublicados.map(nombre => ({ nombre })), error: null }
    }
    if (teesDeLaHermana && tabla === 'courses' && op === 'select' && columnas.includes('fedegolf_club_id')) {
      return { data: { id: FICHA_VARONES, nombre: 'C.G. X - X (VARONES)', fedegolf_club_id: 1 }, error: null }
    }
    if (teesDeLaHermana && tabla === 'course_tees' && op === 'select' && columnas.includes('courses!inner')) {
      const ficha = { id: 'ficha-damas', nombre: 'C.G. X - X (DAMAS)', fedegolf_club_id: 1 }
      return { data: teesDeLaHermana.map(nombre => ({ nombre, genero: 'F', rating: 70, slope: 120, course_id: ficha.id, courses: ficha })), error: null }
    }
    if (tabla === 'ronda_libre_jugadores' && op === 'insert') {
      const filas = payload as Array<{ nombre: string; id?: string }>
      if (baseSinHcpAMano && filas.some(f => 'hcp_a_mano' in f || 'indice_propio' in f)) {
        return { data: null, error: { message: "Could not find the 'hcp_a_mano' column of 'ronda_libre_jugadores' in the schema cache", code: 'PGRST204' } }
      }
      if (fallaInsertConSugerencia && filas.some(f => 'perfil_sugerido_id' in f)) {
        return { data: null, error: { message: 'columna o FK de perfil_sugerido_id', code: fallaInsertConSugerencia } }
      }
      if (fallaInsertSinSugerencia && !filas.some(f => 'perfil_sugerido_id' in f)) {
        return { data: null, error: { message: 'policy', code: fallaInsertSinSugerencia } }
      }
      return { data: filas.map((f, i) => ({ id: idsDevueltos?.[i] ?? f.id ?? `jug-${i}`, nombre: f.nombre })), error: null }
    }
    if (tabla === 'ronda_equipos' && op === 'insert') {
      return fallaEquipos
        ? { data: null, error: { message: 'boom', code: '500' } }
        : { data: { id: `eq-${llamadas.filter(l => l.tabla === 'ronda_equipos').length}` }, error: null }
    }
    if (tabla === 'rondas_libres' && op === 'update' && admin) {
      return fallaCongelado ? { data: null, error: { message: 'boom', code: '500' } } : { data: [{ id: 'ronda-1' }], error: null }
    }
    if (tabla === 'rondas_libres' && op === 'delete') {
      return { data: borradoVacio ? [] : [{ id: 'ronda-1' }], error: null }
    }
    return { data: null, error: null }
  }
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'not', 'limit', 'order', 'in', 'is', 'ilike']) b[m] = vi.fn(() => b)
  for (const m of ['insert', 'delete', 'update']) {
    b[m] = vi.fn((p?: unknown) => {
      op = m
      payload = p
      llamadas.push({ tabla, op: m, payload: p, ...(admin && { admin: true }) })
      return b
    })
  }
  b.select = vi.fn((c?: string) => { columnas = c ?? ''; return b })
  b.single = vi.fn(() => Promise.resolve(resultado()))
  b.maybeSingle = vi.fn(() => Promise.resolve(resultado()))
  b.then = (res: (v: unknown) => void, rej?: (e: unknown) => void) => Promise.resolve(resultado()).then(res, rej)
  return b
}

vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => {
    if (adminRevienta) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY')
    return { from: (tabla: string) => builder(tabla, true) }
  },
}))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: CREADOR_ID } } }) },
    from: (tabla: string) => builder(tabla),
  }),
}))

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: () => ({ allowed: true }),
  rateLimitHeaders: () => ({}),
}))

vi.mock('@/lib/error-tracking', () => ({
  captureError: vi.fn().mockResolvedValue(undefined),
}))

// Plan del creador: free salvo que el test diga otra cosa. Se mockea la capa de
// datos y NO el gate, para que corra la cadena real checkModoAccess → canAccess.
let tierDelCreador: 'free' | 'pro' = 'free'
// `true` = la lectura del plan falla (red, timeout, RLS): getSubscription lanza.
let planIlegible = false
vi.mock('@/lib/data/billing/subscription', () => {
  class SubscriptionReadError extends Error {}
  return {
    SubscriptionReadError,
    getSubscription: async () => {
      if (planIlegible) throw new SubscriptionReadError('fetch failed')
      return {
        tier: tierDelCreador, status: 'active', trialRoundsRemaining: null, trialEndsAt: null,
        isFoundingMember: false, isAdmin: false,
      }
    },
  }
})

// Handicap de equipo: el real, salvo que el test lo haga fallar o devolver sin tabla.
let handicapsDeEquipo: 'real' | 'lanza' | 'sin-tabla' = 'real'
vi.mock('@/lib/data/ronda-libre-equipos', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/data/ronda-libre-equipos')>()
  return {
    ...real,
    handicapsDeEquipoDeRondaNueva: async (...args: Parameters<typeof real.handicapsDeEquipoDeRondaNueva>) => {
      if (handicapsDeEquipo === 'lanza') throw new Error('PostgREST caído')
      if (handicapsDeEquipo === 'sin-tabla') return args[2].map(() => ({ completo: null, juego: null }))
      return real.handicapsDeEquipoDeRondaNueva(...args)
    },
  }
})

// Perfiles que existen en la base (lo lee el cliente de servicio). `'lanza'` = la base no responde.
let perfilesEnLaBase: string[] | 'lanza' = []
const perfilesQueExisten = vi.fn(async (ids: readonly string[]) => {
  if (perfilesEnLaBase === 'lanza') throw new Error('timeout')
  const base = perfilesEnLaBase
  return new Set(ids.filter(id => base.includes(id)))
})
/** Género de cada perfil (`profiles.genero`) para el tee heredado de un varón. */
let generosEnLaBase: Record<string, string> = {}
const generosDePerfiles = vi.fn(async (ids: readonly string[]) => new Map(ids.filter(id => id in generosEnLaBase).map(id => [id, generosEnLaBase[id]])))
vi.mock('@/lib/data/perfiles-existentes', () => ({
  perfilesQueExisten: (ids: readonly string[]) => perfilesQueExisten(ids),
  generosDePerfiles: (ids: readonly string[]) => generosDePerfiles(ids),
}))

// Timba libre: solo admins. Se mockea la fuente única (`isAdmin` real necesita el cliente de servicio).
let esAdminElCreador = false
vi.mock('@/lib/auth/juego-personalizado', () => ({
  puedeCrearJuegoPersonalizado: vi.fn(async () => esAdminElCreador),
}))
// Skins: el interruptor se fuerza por test (cerrado = como hoy en prod; abierto = como lo deja el PR del scorer).
const interruptorSkins = vi.hoisted(() => ({ abierto: true }))
vi.mock('@/lib/auth/skins-libre-abierto', () => ({ get SKINS_LIBRE_ABIERTO() { return interruptorSkins.abierto } }))
// Aptitud de la cancha: sin veredicto (la Timba exige course_id y este gate tiene sus propios tests).
vi.mock('@/lib/data/course-aptitud', () => ({ evaluarRondaLibre: vi.fn(async () => null) }))
// «FedeGolf manda» (LB-21): MANUAL_ARCHIVADA es la ficha manual que redirige a la VARONES FedeGolf.
const MANUAL_ARCHIVADA = '8f64cd3a-0000-4000-8000-000000000001'
const VARONES = 'b1b6ba60-0000-4000-8000-000000000001'
vi.mock('@/lib/data/courses', () => ({
  fichaVigenteParaGuardar: vi.fn(async (_s: unknown, id: string | null) =>
    id === MANUAL_ARCHIVADA ? { id: VARONES, nombre: 'C.G. Los Leones - Los Leones (VARONES)' } : null),
}))

// Skins: los hoyos de la cancha y su rating salen de la base. 18 hoyos con SI 1..18; sin rating (null), el CH cae
// al camino por índice, el mismo de la app. `fallaHoyos` simula la base caída.
let fallaHoyos = false
let sinRating = false
vi.mock('@/lib/data/course-holes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/course-holes')>()),
  resolverHoyosDeLaRonda: vi.fn(async () => {
    if (fallaHoyos) throw new Error('No se pudo leer course_holes: timeout')
    return { hoyos: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 })), loopsResueltos: 0 }
  }),
}))
vi.mock('@/golf/core/course-handicap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/golf/core/course-handicap')>()),
  // Neto exige rating y slope del tee: por defecto la cancha los tiene; `sinRating` simula la lectura vacía.
  resolverCourseData: vi.fn(async (_s: unknown, _c: unknown, _t: unknown, holes: number) => (
    sinRating ? null : { courseRating: holes <= 9 ? 36 : 72, slope: 113, par: holes <= 9 ? 36 : 72, is9Hole: holes <= 9 }
  )),
}))

import { POST } from './route'
import { crearConfigDePlantilla } from '@/golf/formats/personalizado'
import { MENSAJE_TIMBA_UN_CELULAR } from '@/golf/ronda-libre/juego-de-ronda-nueva'
import { CONFIG_SKINS_POR_DEFECTO, type ConfigSkins } from '@/golf/formats/skins'
import { contextoDelSkinsGuardado } from '@/golf/ronda-libre/skins-congelado'
import { evaluarRondaLibre } from '@/lib/data/course-aptitud'
import { resolverCourseData } from '@/golf/core/course-handicap'
import { captureError } from '@/lib/error-tracking'

function req(body: unknown) {
  return new Request('http://test/api/ronda-libre/create', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  }) as unknown as NextRequest
}

const jugador = (nombre: string, user_id: string | null = null) => ({
  nombre, user_id, handicap: 12, tees: 'blanco',
})

function payload(over: Record<string, unknown> = {}) {
  return {
    course_id: null,
    course_name: 'Club de Golf Los Leones',
    tees: 'blanco',
    holes: 18,
    fecha: '2026-10-17',
    hoyo_inicio: 1,
    formato_juego: 'best_ball',
    modo_juego: 'gross',
    admin_mode: true,
    jugadores: [jugador('Juanjo', CREADOR_ID), jugador('Nico'), jugador('Pedro'), jugador('Tomás')],
    equipos: [
      { nombre: 'Equipo 1', jugadorIndices: [0, 1] },
      { nombre: 'Equipo 2', jugadorIndices: [2, 3] },
    ],
    ...over,
  }
}

const escrituras = (tabla: string, op = 'insert') => llamadas.filter(l => l.tabla === tabla && l.op === op)

beforeEach(() => {
  llamadas = []
  teesDeLaHermana = null
  teesPublicados = null
  fallaCongelado = false
  adminRevienta = false
  fallaEquipos = false
  borradoVacio = false
  fallaInsertConSugerencia = null
  fallaInsertSinSugerencia = null
  baseSinHcpAMano = false
  idsDevueltos = null
  esAdminElCreador = false
  fallaHoyos = false; sinRating = false
  handicapsDeEquipo = 'real'
  perfilesEnLaBase = []
  perfilesQueExisten.mockClear()
  tierDelCreador = 'free'
  vi.stubEnv('NEXT_PUBLIC_PAYWALL_ENABLED', 'true')
})

afterEach(() => vi.unstubAllEnvs())

describe('POST /api/ronda-libre/create — gate Pro del modo neto', () => {
  const match = (modo: 'gross' | 'neto') => payload({
    formato_juego: 'match_play',
    modo_juego: modo,
    jugadores: [jugador('Juanjo', CREADOR_ID), jugador('Nico')],
    equipos: undefined,
  })

  it('free + match play neto → 403 pro_required y no se crea nada', async () => {
    const res = await POST(req(match('neto')))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body).toMatchObject({ error: 'pro_required', feature: 'match-play-neto', requiredTier: 'pro' })
    expect(body.message).toMatch(/plan Pro/)
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })

  it('no se pudo leer el plan + match play neto → 503 reintentable, no 403 pro_required', async () => {
    planIlegible = true
    try {
      const res = await POST(req(match('neto')))
      expect(res.status).toBe(503)
      const body = await res.json()
      expect(body).toEqual({ error: 'plan_unavailable', message: 'No pudimos verificar tu plan. Intenta de nuevo en unos segundos.' })
      expect(escrituras('rondas_libres')).toHaveLength(0)
    } finally {
      planIlegible = false
    }
  })

  it('free + best ball neto → 403 (no es sólo match play)', async () => {
    const res = await POST(req(payload({ modo_juego: 'neto' })))
    expect(res.status).toBe(403)
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })

  it('free + match play gross → se crea (gross es libre)', async () => {
    const res = await POST(req(match('gross')))
    expect(res.status).toBe(200)
    expect(escrituras('rondas_libres')[0].payload).toMatchObject({ formato_juego: 'match_play', modo_juego: 'gross' })
  })

  it('Pro + match play neto → se crea en neto', async () => {
    tierDelCreador = 'pro'
    const res = await POST(req(match('neto')))
    expect(res.status).toBe(200)
    expect(escrituras('rondas_libres')[0].payload).toMatchObject({ modo_juego: 'neto' })
  })

  it('paywall apagado → free crea match play neto', async () => {
    vi.stubEnv('NEXT_PUBLIC_PAYWALL_ENABLED', 'false')
    const res = await POST(req(match('neto')))
    expect(res.status).toBe(200)
  })
})

describe('POST /api/ronda-libre/create — validación de entrada', () => {
  it('una posición de equipo fuera de la lista se rechaza ANTES de crear nada', async () => {
    const res = await POST(req(payload({
      equipos: [
        { nombre: 'Equipo 1', jugadorIndices: [0, 1] },
        { nombre: 'Equipo 2', jugadorIndices: [2, 7] },
      ],
    })))
    expect(res.status).toBe(400)
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })

  it('un jugador en dos equipos se rechaza aunque los tamaños cuadren', async () => {
    const res = await POST(req(payload({
      equipos: [
        { nombre: 'Equipo 1', jugadorIndices: [0, 0] },
        { nombre: 'Equipo 2', jugadorIndices: [1, 1] },
      ],
    })))
    expect(res.status).toBe(400)
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })

  it('una fecha que no existe en el calendario es 400, no un 500 de Postgres', async () => {
    const res = await POST(req(payload({ fecha: '2026-02-30' })))
    expect(res.status).toBe(400)
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })

  it('una ronda de 9 sale del 1 o del 10: otra salida (p. ej. el 5) es 400 con un mensaje claro', async () => {
    const res = await POST(req(payload({ holes: 9, hoyo_inicio: 5 })))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('Una ronda de 9 hoyos sale del hoyo 1 (ida) o del 10 (vuelta).')
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })

  it('las reglas de la UI corren también en el servidor (match play = 2 jugadores)', async () => {
    const res = await POST(req(payload({ formato_juego: 'match_play', equipos: undefined })))
    expect(res.status).toBe(400)
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })
})

describe('POST /api/ronda-libre/create — escritura', () => {
  it('una ronda pedida sobre la ficha manual archivada se crea sobre la VARONES vigente (LB-21)', async () => {
    const res = await POST(req(payload({ course_id: MANUAL_ARCHIVADA })))
    expect(res.status).toBe(200)
    const fila = escrituras('rondas_libres')[0].payload as Record<string, unknown>
    expect(fila.course_id).toBe(VARONES)
    expect(fila.course_name).toBe('C.G. Los Leones - Los Leones (VARONES)')
  })

  it('los cálculos (aptitud, hándicap de equipo) usan la misma ficha vigente que se guarda, nunca la archivada', async () => {
    tierDelCreador = 'pro'
    vi.mocked(evaluarRondaLibre).mockClear()
    vi.mocked(resolverCourseData).mockClear()
    const res = await POST(req(payload({ course_id: MANUAL_ARCHIVADA, formato_juego: 'scramble' })))
    expect(res.status).toBe(200)
    expect(vi.mocked(evaluarRondaLibre).mock.calls.map(c => c[1])).toEqual([VARONES])
    const canchasDelHandicap = vi.mocked(resolverCourseData).mock.calls.map(c => c[1])
    expect(canchasDelHandicap.length).toBeGreaterThan(0)
    expect(canchasDelHandicap.every(c => c === VARONES)).toBe(true)
  })

  it('crea la ronda por equipos con cada jugador en su equipo', async () => {
    const res = await POST(req(payload()))
    expect(res.status).toBe(200)
    const miembros = escrituras('ronda_equipo_jugadores').map(l => (l.payload as Array<{ jugador_id: string }>).map(m => m.jugador_id))
    expect(miembros).toEqual([['jug-0', 'jug-1'], ['jug-2', 'jug-3']])
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(0)
  })

  it('el user_id de un rival lo decide el servidor, no el body', async () => {
    const res = await POST(req(payload({
      formato_juego: 'stroke_play',
      equipos: undefined,
      jugadores: [jugador('Juanjo', CREADOR_ID), jugador('Otro', OTRO_USUARIO_ID)],
    })))
    expect(res.status).toBe(200)
    const filas = escrituras('ronda_libre_jugadores')[0].payload as Array<{ user_id: string | null }>
    expect(filas.map(f => f.user_id)).toEqual([CREADOR_ID, null])
  })

  it('si un equipo no se graba, la ronda se deshace en vez de quedar sin equipos', async () => {
    fallaEquipos = true
    const res = await POST(req(payload()))
    expect(res.status).toBe(500)
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(1)
  })

  it('scramble guarda los dos handicaps de equipo (35/15 sobre el handicap de cada jugador)', async () => {
    const res = await POST(req(payload({ formato_juego: 'scramble' })))
    expect(res.status).toBe(200)
    // Sin cancha: course handicap = índice (12). 0,35×12 + 0,15×12 = 6.
    const equipos = escrituras('ronda_equipos').map(l => l.payload as { handicap_equipo: number; handicap_equipo_juego: number })
    expect(equipos.map(e => [e.handicap_equipo, e.handicap_equipo_juego])).toEqual([[6, 6], [6, 6]])
  })

  it('si el cálculo del handicap de equipo falla, no se crea nada (no queda una ronda sin equipos)', async () => {
    handicapsDeEquipo = 'lanza'
    const res = await POST(req(payload({ formato_juego: 'scramble' })))
    expect(res.status).toBe(500)
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })

  it('un equipo de bola compartida sin handicap de equipo es 400 antes de crear nada (no juega con 0)', async () => {
    handicapsDeEquipo = 'sin-tabla'
    const res = await POST(req(payload({ formato_juego: 'foursome' })))
    expect(res.status).toBe(400)
    expect(escrituras('rondas_libres')).toHaveLength(0)
  })

  it('si el deshacer no borra nada (RLS devuelve 0 filas sin error), queda registrado', async () => {
    fallaEquipos = true
    borradoVacio = true
    const { captureError } = await import('@/lib/error-tracking')
    const res = await POST(req(payload()))
    expect(res.status).toBe(500)
    expect(captureError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'deshacer ronda borró 0 filas' }),
      expect.objectContaining({ context: 'ronda-libre.create.deshacer' }),
    )
  })
})

describe('POST /api/ronda-libre/create — cuenta elegida para un rival (perfil_sugerido_id)', () => {
  const NICO_ID = '33333333-3333-4333-8333-333333333333'
  const PEDRO_ID = '44444444-4444-4444-8444-444444444444'
  const conCuenta = (nombre: string, perfil: string) => ({ ...jugador(nombre), perfil_sugerido_id: perfil })
  const stroke = (jugadores: unknown[]) => payload({ formato_juego: 'stroke_play', equipos: undefined, jugadores })
  type Fila = { user_id: string | null; perfil_sugerido_id?: string | null }
  const filas = () => escrituras('ronda_libre_jugadores')[0].payload as Fila[]

  it('se graba la cuenta elegida en perfil_sugerido_id y el user_id del rival sigue null (#581)', async () => {
    perfilesEnLaBase = [NICO_ID]
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conCuenta('Nico', NICO_ID), jugador('Tomás')])))
    expect(res.status).toBe(200)
    expect(filas().map(f => f.user_id)).toEqual([CREADOR_ID, null, null])
    expect(filas().map(f => f.perfil_sugerido_id ?? null)).toEqual([null, NICO_ID, null])
  })

  describe('el tee de la ronda no se valida contra la ficha (decisión CTO vuelta 4: nunca dejar sin salida en cancha)', () => {
    it('ficha VARONES sin tees propios y carta DAMAS con «Negro/Blanca»: el tee genérico que ofrece el asistente crea la ronda', async () => {
      teesDeLaHermana = ['Negro', 'Blanca']
      const res = await POST(req(payload({ formato_juego: 'stroke_play', equipos: undefined, course_id: FICHA_VARONES, tees: 'blanco',
        jugadores: [jugador('Juanjo', CREADOR_ID), jugador('Tomás')].map(j => ({ ...j, tees: null })) })))
      expect(res.status).toBe(200)
      expect(escrituras('rondas_libres')).toHaveLength(1)
    })
  })

  describe('el rojo es solo de damas: un varón conocido sin tee propio no hereda el rojo de la ronda', () => {
    const rojo = (jugadores: unknown[]) => payload({ formato_juego: 'stroke_play', equipos: undefined, tees: 'rojo', jugadores })
    const conTee = (j: object, tees: string | null) => ({ ...j, tees })
    const hereda = (j: object) => conTee(j, null)

    it('rival con cuenta de varón sin tee propio: 400 pidiendo su tee, antes de crear nada', async () => {
      perfilesEnLaBase = [NICO_ID]
      generosEnLaBase = { [NICO_ID]: 'M', [CREADOR_ID]: 'F' }
      const res = await POST(req(rojo([conTee(jugador('Ana', CREADOR_ID), 'rojo'), hereda(conCuenta('Nico', NICO_ID))])))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe('Elige el tee de Nico: el rojo es solo de damas.')
      expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
    })

    it('creador varón sin tee propio: 400; con el rojo elegido por él (explícito) se respeta', async () => {
      generosEnLaBase = { [CREADOR_ID]: 'M' }
      const sinTee = await POST(req(rojo([hereda(jugador('Juanjo', CREADOR_ID)), hereda(jugador('Tomás'))])))
      expect(sinTee.status).toBe(400)
      expect((await sinTee.json()).error).toBe('Elige el tee de Juanjo: el rojo es solo de damas.')
      const elegido = await POST(req(rojo([conTee(jugador('Juanjo', CREADOR_ID), 'rojo'), hereda(jugador('Tomás'))])))
      expect(elegido.status).toBe(200)
    })

    it('invitado (sin género conocido), dama, o un varón con su propio tee: hereda o juega el suyo como siempre', async () => {
      perfilesEnLaBase = [NICO_ID, PEDRO_ID]
      generosEnLaBase = { [CREADOR_ID]: 'F', [NICO_ID]: 'F', [PEDRO_ID]: 'M' }
      const res = await POST(req(rojo([conTee(jugador('Ana', CREADOR_ID), 'rojo'), hereda(jugador('Tomás')), hereda(conCuenta('Nico', NICO_ID)), conTee(conCuenta('Pedro', PEDRO_ID), 'azul')])))
      expect(res.status).toBe(200)
      expect((escrituras('ronda_libre_jugadores')[0].payload as Array<{ tees: string }>).map(f => f.tees)).toEqual(['rojo', 'rojo', 'rojo', 'azul'])
    })

    it('con un tee de la ronda que no es rojo no se lee ningún género', async () => {
      generosDePerfiles.mockClear()
      generosEnLaBase = { [CREADOR_ID]: 'M' }
      const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), jugador('Tomás')])))
      expect(res.status).toBe(200)
      expect(generosDePerfiles).not.toHaveBeenCalled()
    })
  })

  describe('neto en una carta que solo publica el Rojo de damas: un varón no tiene hándicap de cancha', () => {
    const conTee = (j: object, tees: string | null) => ({ ...j, tees })
    const enSoloRojo = (jugadores: unknown[], over: object = {}) => payload({
      formato_juego: 'stroke_play', equipos: undefined, modo_juego: 'neto', course_id: FICHA_VARONES, tees: 'rojo', jugadores, ...over,
    })
    const ana = conTee(jugador('Ana', CREADOR_ID), 'rojo')
    const nico = conTee(conCuenta('Nico', NICO_ID), 'blanco')
    beforeEach(() => {
      teesPublicados = ['rojo']
      perfilesEnLaBase = [NICO_ID]
      generosEnLaBase = { [CREADOR_ID]: 'F', [NICO_ID]: 'M' }
    })

    it('rival varón en la ronda de una dama: 400 que lo nombra, antes de crear nada', async () => {
      const res = await POST(req(enSoloRojo([ana, nico])))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe('Nico no tiene tee en esta carta. Vuelve a elegir la cancha o juega Gross.')
      expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
    })
    it('creador varón: también', async () => {
      generosEnLaBase = { [CREADOR_ID]: 'M' }
      const res = await POST(req(enSoloRojo([conTee(jugador('Juanjo', CREADOR_ID), 'blanco')], { tees: 'blanco' })))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe('Vuelve a elegir la cancha o juega Gross.')
    })
    it('gross, sin índice, solo damas, invitado sin género y carta con otro tee: se crea', async () => {
      const crea = async (body: unknown) => expect((await POST(req(body))).status).toBe(200)
      await crea(enSoloRojo([ana, nico], { modo_juego: 'gross' }))
      await crea(enSoloRojo([ana, { ...nico, handicap: null }]))
      await crea(enSoloRojo([ana, conTee(jugador('Tomás'), 'rojo')]))
      generosEnLaBase = { [CREADOR_ID]: 'F', [NICO_ID]: 'F' }
      await crea(enSoloRojo([ana, conTee(nico, 'rojo')]))
      generosEnLaBase = { [CREADOR_ID]: 'F', [NICO_ID]: 'M' }
      teesPublicados = ['blanco', 'rojo']
      generosDePerfiles.mockClear()
      await crea(enSoloRojo([ana, nico]))
      expect(generosDePerfiles).not.toHaveBeenCalled()
    })
    it('si los tees no se pueden leer, en neto no se crea a ciegas: 503 para reintentar, y avisa; en gross se crea igual', async () => {
      teesPublicados = 'lanza'
      const res = await POST(req(enSoloRojo([ana, nico])))
      expect([res.status, (await res.json()).error]).toEqual([503, 'No pudimos leer la cancha. Intenta de nuevo.'])
      expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
      expect((await POST(req(enSoloRojo([ana, nico], { modo_juego: 'gross' })))).status).toBe(200)
      expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'ronda-libre.create.neto-sin-tee' }))
    })
  })

  it('una cuenta que no existe es 400 con el nombre del rival, antes de crear nada', async () => {
    perfilesEnLaBase = [NICO_ID]
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conCuenta('Nico', NICO_ID), conCuenta('Pedro', PEDRO_ID)])))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('No encontramos la cuenta de Pedro. Vuelve a buscar su cuenta o elige «Invitado».')
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('la misma cuenta en dos rivales es 400, antes de crear nada', async () => {
    perfilesEnLaBase = [NICO_ID]
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conCuenta('Nico', NICO_ID), conCuenta('Nicolás', NICO_ID)])))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('Nicolás está dos veces en la ronda')
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('el creador no puede elegirse a sí mismo como rival', async () => {
    perfilesEnLaBase = [CREADOR_ID]
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conCuenta('Juanjo bis', CREADOR_ID)])))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('Tú ya juegas esta ronda')
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('si la base no responde, la ronda se crea igual sin la sugerencia (y queda registrado)', async () => {
    perfilesEnLaBase = 'lanza'
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conCuenta('Nico', NICO_ID)])))
    expect(res.status).toBe(200)
    expect(filas().every(f => !('perfil_sugerido_id' in f))).toBe(true)
    const { captureError } = await import('@/lib/error-tracking')
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'ronda-libre.create.perfil-sugerido' }))
  })

  // El invariante: la sugerencia nunca impide jugar. Columna aún no aplicada en
  // prod (PGRST204/42703), cuenta borrada entre la validación y el INSERT (23503),
  // permisos (42501) o el rollback de la migración: la ronda se crea sin ella.
  it.each(['PGRST204', '42703', '23503', '42501'])(
    'si el INSERT con la sugerencia falla (%s), se reintenta una vez sin ella y la ronda se crea',
    async (code) => {
      const { captureError } = await import('@/lib/error-tracking')
      vi.mocked(captureError).mockClear()
      perfilesEnLaBase = [NICO_ID]
      fallaInsertConSugerencia = code
      const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conCuenta('Nico', NICO_ID)])))
      expect(res.status).toBe(200)
      const inserts = escrituras('ronda_libre_jugadores')
      expect(inserts).toHaveLength(2)
      expect((inserts[0].payload as Fila[]).some(f => f.perfil_sugerido_id === NICO_ID)).toBe(true)
      const reintento = inserts[1].payload as Fila[]
      expect(reintento.every(f => !('perfil_sugerido_id' in f))).toBe(true)
      expect(reintento.map(f => f.user_id)).toEqual([CREADOR_ID, null])
      expect(escrituras('rondas_libres', 'delete')).toHaveLength(0)
      expect(captureError).toHaveBeenCalledWith(
        expect.objectContaining({ code }),
        expect.objectContaining({ context: 'ronda-libre.create.perfil-sugerido-insert', level: 'warning' }),
      )
    },
  )

  it('un INSERT que falla por otra causa no se reintenta: 500 y la ronda se deshace', async () => {
    perfilesEnLaBase = [NICO_ID]
    fallaInsertConSugerencia = '23514'
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conCuenta('Nico', NICO_ID)])))
    expect(res.status).toBe(500)
    expect(escrituras('ronda_libre_jugadores')).toHaveLength(1)
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(1)
  })

  it('si el reintento sin la sugerencia también falla: 500, la ronda se deshace y el error cruza los dos registros', async () => {
    const { captureError } = await import('@/lib/error-tracking')
    vi.mocked(captureError).mockClear()
    perfilesEnLaBase = [NICO_ID]
    fallaInsertConSugerencia = '23503'
    fallaInsertSinSugerencia = '42501'
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conCuenta('Nico', NICO_ID)])))
    expect(res.status).toBe(500)
    expect(escrituras('ronda_libre_jugadores')).toHaveLength(2)
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(1)
    expect(captureError).toHaveBeenCalledWith(
      expect.objectContaining({ code: '42501' }),
      expect.objectContaining({ context: 'ronda-libre.create.insert-jugadores', meta: { rondaId: 'ronda-1', reintentoSinSugerencia: true } }),
    )
  })

  it('sin cuentas elegidas no se consulta la base ni se nombra la columna', async () => {
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), jugador('Nico')])))
    expect(res.status).toBe(200)
    expect(perfilesQueExisten).not.toHaveBeenCalled()
    expect(filas().every(f => !('perfil_sugerido_id' in f))).toBe(true)
  })

  it('al creador y a un invitado no se les graba sugerencia aunque el body la traiga', async () => {
    perfilesEnLaBase = [NICO_ID, PEDRO_ID]
    const res = await POST(req(stroke([
      { ...jugador('Juanjo', CREADOR_ID), perfil_sugerido_id: PEDRO_ID },
      { ...conCuenta('Nico', NICO_ID), is_guest: true },
    ])))
    expect(res.status).toBe(200)
    expect(perfilesQueExisten).not.toHaveBeenCalled()
    expect(filas().every(f => !('perfil_sugerido_id' in f))).toBe(true)
  })

  it('una fila con datos de invitado no lleva sugerencia aunque is_guest venga en false', async () => {
    perfilesEnLaBase = [NICO_ID, PEDRO_ID]
    const res = await POST(req(stroke([
      jugador('Juanjo', CREADOR_ID),
      { ...conCuenta('Nico', NICO_ID), is_guest: false, telefono_invitado: '+56911111111' },
      { ...conCuenta('Pedro', PEDRO_ID), is_guest: false, nombre_invitado: 'Pedro' },
    ])))
    expect(res.status).toBe(200)
    expect(perfilesQueExisten).not.toHaveBeenCalled()
    expect(filas().every(f => !('perfil_sugerido_id' in f))).toBe(true)
  })

  it('invariante: la sugerencia solo va en rivales con cuenta, sin user_id ni datos de invitado', async () => {
    perfilesEnLaBase = [NICO_ID, PEDRO_ID]
    const res = await POST(req(stroke([
      { ...jugador('Juanjo', CREADOR_ID), perfil_sugerido_id: PEDRO_ID },
      conCuenta('Nico', NICO_ID),
      { ...conCuenta('Pedro', PEDRO_ID), is_guest: true, telefono_invitado: '+56922222222', nombre_invitado: 'Pedro' },
      { ...jugador('Tomás'), telefono_invitado: '+56933333333' },
    ])))
    expect(res.status).toBe(200)
    type FilaCompleta = Fila & { is_guest: boolean; telefono_invitado: string | null; nombre_invitado: string | null }
    const conSugerencia = (filas() as FilaCompleta[]).filter(f => f.perfil_sugerido_id)
    expect(conSugerencia.map(f => f.perfil_sugerido_id)).toEqual([NICO_ID])
    for (const f of conSugerencia) {
      expect(f).toMatchObject({ user_id: null, is_guest: false, telefono_invitado: null, nombre_invitado: null })
    }
  })
})

describe('POST /api/ronda-libre/create — Timba libre (formato personalizado)', () => {
  const CANCHA = '33333333-3333-4333-8333-333333333333'
  const reglas = (modo: 'gross' | 'neto' = 'gross') => ({ ...crearConfigDePlantilla('dos_cero_dos'), modo })
  const timba = (over: Record<string, unknown> = {}) => payload({
    course_id: CANCHA, formato_juego: 'personalizado', equipos: undefined,
    jugadores: [jugador('Juanjo', CREADOR_ID), jugador('Nico'), jugador('Pedro'), jugador('Tomás')],
    reglas_juego: reglas(), ...over,
  })
  const rondaInsertada = () => escrituras('rondas_libres')[0]?.payload as Record<string, unknown> | undefined
  const filasJugadores = () => escrituras('ronda_libre_jugadores')[0]?.payload as Array<{ id?: string; nombre: string }>

  it('un usuario que no es admin recibe 403 y no se crea nada', async () => {
    const res = await POST(req(timba()))
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('Timba libre todavía no está disponible para tu cuenta.')
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('admin: la ronda se inserta con reglas_juego y cada fila de jugador con el id de su posición (cláusula 2)', async () => {
    esAdminElCreador = true
    const res = await POST(req(timba()))
    expect(res.status).toBe(200)
    const guardadas = rondaInsertada()?.reglas_juego as { config: { plantilla: string }; jugadorIds: string[] }
    expect(rondaInsertada()?.formato_juego).toBe('personalizado')
    expect(guardadas.config.plantilla).toBe('dos_cero_dos')
    expect(guardadas.jugadorIds).toHaveLength(4)
    expect(new Set(guardadas.jugadorIds).size).toBe(4)
    expect(filasJugadores().map(f => f.id)).toEqual(guardadas.jugadorIds)
    expect(filasJugadores().map(f => f.nombre)).toEqual(['Juanjo', 'Nico', 'Pedro', 'Tomás'])
  })

  it('si la base devuelve otras filas que las de jugadorIds, la ronda se deshace', async () => {
    esAdminElCreador = true
    idsDevueltos = ['x-0', 'x-1', 'x-2', 'x-3']
    const res = await POST(req(timba()))
    expect(res.status).toBe(500)
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(1)
  })

  it('neto en 27 hoyos es 400 antes de crear nada (cláusula 8)', async () => {
    esAdminElCreador = true
    const res = await POST(req(timba({ holes: 27, modo_juego: 'neto', reglas_juego: reglas('neto') })))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('Por ahora, el juego neto es para rondas de 9 o 18 hoyos.')
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('sin cancha del catálogo es 400 (sin par por hoyo no hay greenie ni birdie)', async () => {
    esAdminElCreador = true
    const res = await POST(req(timba({ course_id: null })))
    expect(res.status).toBe(400)
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('sin admin_mode (cada uno en su celular) es 400 con el mensaje de la UI, sin crear nada', async () => {
    esAdminElCreador = true
    const res = await POST(req(timba({ admin_mode: false })))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(MENSAJE_TIMBA_UN_CELULAR)
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('reglas inválidas o con otro modo que la ronda son 400', async () => {
    esAdminElCreador = true
    expect((await POST(req(timba({ reglas_juego: { plantilla: 'x' } })))).status).toBe(400)
    expect((await POST(req(timba({ modo_juego: 'neto' })))).status).toBe(400)
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('reglas_juego en un formato que no es Timba es 400', async () => {
    const res = await POST(req(payload({ reglas_juego: reglas() })))
    expect(res.status).toBe(400)
    expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)
  })

  it('un formato que no existe sigue siendo 400', async () => {
    const res = await POST(req(payload({ formato_juego: 'inventado' })))
    expect(res.status).toBe(400)
  })
})

describe('POST /api/ronda-libre/create — equipos con hándicap del club (scramble rápido)', () => {
  type FilaEquipo = Record<string, unknown>
  const club = (over: Record<string, unknown> = {}, clubOver: Record<string, unknown> = {}) => payload({
    formato_juego: 'scramble',
    modo_juego: 'neto',
    // El body trae admin_mode, pero en este modo lo decide el servidor.
    admin_mode: false,
    jugadores: [{ nombre: 'Juanjo', user_id: CREADOR_ID, handicap: null, tees: 'blanco' }],
    equipos: undefined,
    equipos_de_club: {
      equipos: [{ nombre: 'Los Tigres', handicap: 8 }, { nombre: '', handicap: 36 }, { nombre: 'Halcones', handicap: 0 }],
      quien_anota: 'uno',
      ...clubOver,
    },
    ...over,
  })
  const equiposGrabados = () => escrituras('ronda_equipos').map(l => l.payload as FilaEquipo)
  const nadaEscrito = () => expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)

  beforeEach(() => { tierDelCreador = 'pro' })

  it('neto: el número del club va a las dos columnas, con origen club y el nombre por defecto si viene vacío', async () => {
    const res = await POST(req(club()))
    expect(res.status).toBe(200)
    expect(equiposGrabados().map(e => [e.nombre, e.handicap_equipo, e.handicap_equipo_juego, e.handicap_origen])).toEqual([
      ['Los Tigres', 8, 8, 'club'], ['Equipo 2', 36, 36, 'club'], ['Halcones', 0, 0, 'club'],
    ])
  })

  it('el creador es la única tarjeta y el único miembro del equipo 1; los demás equipos van sin miembros', async () => {
    await POST(req(club()))
    expect(escrituras('ronda_libre_jugadores')[0].payload).toHaveLength(1)
    const miembros = escrituras('ronda_equipo_jugadores')
    expect(miembros).toHaveLength(1)
    expect(miembros[0].payload).toEqual([{ equipo_id: 'eq-1', jugador_id: 'jug-0', orden: 0 }])
  })

  it('un celular para todos: admin_mode lo pone el servidor aunque el body diga false, y nadie queda de anotador', async () => {
    await POST(req(club()))
    expect(escrituras('rondas_libres')[0].payload).toMatchObject({ admin_mode: true, admin_user_id: CREADOR_ID })
    expect(equiposGrabados().every(e => !('anotador_user_id' in e))).toBe(true)
  })

  it('un solo equipo no pregunta quién anota y es de un celular', async () => {
    const res = await POST(req(club({}, { equipos: [{ nombre: 'Los Tigres', handicap: 8 }], quien_anota: null })))
    expect(res.status).toBe(200)
    expect(escrituras('rondas_libres')[0].payload).toMatchObject({ admin_mode: true })
  })

  it('un celular por equipo: sin admin_mode aunque el body diga true, y el equipo 1 lo anota el creador', async () => {
    const res = await POST(req(club({ admin_mode: true }, { quien_anota: 'cada_equipo' })))
    expect(res.status).toBe(200)
    expect(escrituras('rondas_libres')[0].payload).not.toHaveProperty('admin_mode')
    expect(equiposGrabados().map(e => e.anotador_user_id)).toEqual([CREADOR_ID, undefined, undefined])
  })

  it('gross: sin hándicap en las dos columnas aunque el body lo traiga', async () => {
    const res = await POST(req(club({ modo_juego: 'gross' }, {
      equipos: [{ nombre: 'Los Tigres', handicap: 8 }, { nombre: 'Halcones', handicap: null }],
    })))
    expect(res.status).toBe(200)
    expect(equiposGrabados().map(e => [e.handicap_equipo, e.handicap_equipo_juego])).toEqual([[null, null], [null, null]])
  })

  it('neto sin hándicap se crea y graba null en las dos columnas (se escribe en la ronda, bug 28-nov)', async () => {
    const res = await POST(req(club({}, {
      equipos: [{ nombre: 'Los Tigres', handicap: null }, { nombre: 'Halcones', handicap: 12 }],
    })))
    expect(res.status).toBe(200)
    expect(equiposGrabados().map(e => [e.handicap_equipo, e.handicap_equipo_juego])).toEqual([[null, null], [12, 12]])
    expect(equiposGrabados().every(e => e.handicap_origen === 'club')).toBe(true)
  })

  it('9 hoyos: el número del club tal cual (no se parte) hasta 18; 19 se rechaza', async () => {
    const nueve = (handicap: number) => club({ holes: 9 }, { equipos: [{ nombre: 'Los Tigres', handicap }], quien_anota: null })
    expect((await POST(req(nueve(18)))).status).toBe(200)
    expect(equiposGrabados()[0]).toMatchObject({ handicap_equipo: 18, handicap_equipo_juego: 18 })
    llamadas = []
    const res = await POST(req(nueve(19)))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('El hándicap de Los Tigres va de 0 a 18, sin decimales.')
    nadaEscrito()
  })

  it('27 hoyos se rechaza antes de crear nada', async () => {
    const res = await POST(req(club({ holes: 27 })))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('Este modo se juega a 9 o 18 hoyos.')
    nadaEscrito()
  })

  it('5 equipos se rechaza con la frase del modo', async () => {
    const cinco = Array.from({ length: 5 }, (_, i) => ({ nombre: `E${i}`, handicap: 10 }))
    const res = await POST(req(club({}, { equipos: cinco })))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('Este modo admite hasta 4 equipos.')
    nadaEscrito()
  })

  it('un hándicap con decimales se rechaza', async () => {
    const res = await POST(req(club({}, { equipos: [{ nombre: 'Los Tigres', handicap: 8.5 }], quien_anota: null })))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('El hándicap de Los Tigres va de 0 a 36, sin decimales.')
    nadaEscrito()
  })

  it('equipos con jugadores y equipos del club juntos se rechaza', async () => {
    const res = await POST(req(club({ equipos: [{ nombre: 'Equipo 1', jugadorIndices: [0] }] })))
    expect(res.status).toBe(400)
    nadaEscrito()
  })

  it('equipos: [] cuenta como ausente (el cliente de la ronda con jugadores lo manda vacío en formatos de equipo)', async () => {
    const res = await POST(req(club({ equipos: [] })))
    expect(res.status).toBe(200)
    expect(equiposGrabados()).toHaveLength(3)
  })

  it('con 2 o más equipos hay que decir quién anota', async () => {
    const res = await POST(req(club({}, { quien_anota: null })))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('Elige quién anota.')
    nadaEscrito()
  })

  it('solo en scramble', async () => {
    const res = await POST(req(club({ formato_juego: 'foursome' })))
    expect(res.status).toBe(400)
    nadaEscrito()
  })

  it('si un equipo no se graba, la ronda se deshace', async () => {
    fallaEquipos = true
    const res = await POST(req(club()))
    expect(res.status).toBe(500)
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(1)
  })

  it('la ronda con jugadores no nombra las columnas nuevas (no depende de la migración)', async () => {
    const res = await POST(req(payload({ formato_juego: 'scramble' })))
    expect(res.status).toBe(200)
    for (const e of equiposGrabados()) {
      expect(e).not.toHaveProperty('handicap_origen')
      expect(e).not.toHaveProperty('anotador_user_id')
    }
  })

  describe('drives (registro opcional)', () => {
    const CUATRO = ['Pedro', 'Juan', 'Diego', 'Tomás']
    const conDrives = (equipos: unknown[], over: Record<string, unknown> = {}) =>
      club(over, { equipos, quien_anota: 'cada_equipo', anotar_drives: true })

    it('sin drives: ni drives_minimo en la ronda ni drive_jugadores en los equipos (la fila de siempre)', async () => {
      const res = await POST(req(club()))
      expect(res.status).toBe(200)
      expect(escrituras('rondas_libres')[0].payload).not.toHaveProperty('drives_minimo')
      for (const e of equiposGrabados()) expect(e).not.toHaveProperty('drive_jugadores')
    })

    it('unos driveJugadores sueltos sin anotar_drives no se graban', async () => {
      const res = await POST(req(club({}, { equipos: [{ nombre: 'Los Tigres', handicap: 8, driveJugadores: CUATRO }], quien_anota: null })))
      expect(res.status).toBe(200)
      expect(equiposGrabados()[0]).not.toHaveProperty('drive_jugadores')
      expect(escrituras('rondas_libres')[0].payload).not.toHaveProperty('drives_minimo')
    })

    it('con drives a 18: mínimo 4 y los jugadores de cada equipo, sin espacios', async () => {
      const res = await POST(req(conDrives([
        { nombre: 'Los Tigres', handicap: 8, driveJugadores: [' Pedro ', 'Juan', 'Diego', 'Tomás'] },
        { nombre: 'Halcones', handicap: 10, driveJugadores: ['Ana', 'Bea', 'Caro', 'Dani'] },
      ])))
      expect(res.status).toBe(200)
      expect(escrituras('rondas_libres')[0].payload).toMatchObject({ drives_minimo: 4 })
      expect(equiposGrabados().map(e => e.drive_jugadores)).toEqual([CUATRO, ['Ana', 'Bea', 'Caro', 'Dani']])
    })

    it('con drives a 9: mínimo 2', async () => {
      const res = await POST(req(club({ holes: 9 }, {
        equipos: [{ nombre: 'Los Tigres', handicap: 8, driveJugadores: CUATRO }], quien_anota: null, anotar_drives: true,
      })))
      expect(res.status).toBe(200)
      expect(escrituras('rondas_libres')[0].payload).toMatchObject({ drives_minimo: 2 })
    })

    it('el mínimo elegido al crear se graba; 0 = sin mínimo → null', async () => {
      const dos = [{ nombre: 'Los Tigres', handicap: 8, driveJugadores: CUATRO }, { nombre: 'Halcones', handicap: 10, driveJugadores: ['Ana', 'Bea', 'Caro', 'Dani'] }]
      const tres = await POST(req(club({}, { equipos: dos, quien_anota: 'cada_equipo', anotar_drives: true, drives_minimo: 3 })))
      expect(tres.status).toBe(200)
      expect(escrituras('rondas_libres')[0].payload).toMatchObject({ drives_minimo: 3 })
    })

    it('mínimo 0: se anotan drives sin mínimo (drives_minimo null, los jugadores igual)', async () => {
      const res = await POST(req(club({}, { equipos: [{ nombre: 'Los Tigres', handicap: 8, driveJugadores: CUATRO }], quien_anota: null, anotar_drives: true, drives_minimo: 0 })))
      expect(res.status).toBe(200)
      expect(escrituras('rondas_libres')[0].payload).toMatchObject({ drives_minimo: null })
      expect(equiposGrabados()[0].drive_jugadores).toEqual(CUATRO)
    })

    it('un mínimo sobre el tope de los hoyos, con decimales o que no es número no crea nada', async () => {
      const uno = [{ nombre: 'Los Tigres', handicap: 8, driveJugadores: CUATRO }]
      const sobre = await POST(req(club({ holes: 9 }, { equipos: uno, quien_anota: null, anotar_drives: true, drives_minimo: 3 })))
      expect(sobre.status).toBe(400)
      expect((await sobre.json()).error).toBe('El mínimo de drives por jugador va de 0 a 2 en 9 hoyos.')
      const decimal = await POST(req(club({}, { equipos: uno, quien_anota: null, anotar_drives: true, drives_minimo: 2.5 })))
      expect(decimal.status).toBe(400)
      const texto = await POST(req(club({}, { equipos: uno, quien_anota: null, anotar_drives: true, drives_minimo: '3' })))
      expect(texto.status).toBe(400)
      nadaEscrito()
    })

    it('un equipo sin sus 4 jugadores o con dos iguales no crea nada', async () => {
      const faltan = await POST(req(conDrives([{ nombre: 'Los Tigres', handicap: 8, driveJugadores: ['Pedro', 'Juan', '', 'Tomás'] }])))
      expect(faltan.status).toBe(400)
      expect((await faltan.json()).error).toContain('4 jugadores de Los Tigres')
      const repetidos = await POST(req(conDrives([{ nombre: 'Los Tigres', handicap: 8, driveJugadores: ['Pedro', 'pedro', 'Diego', 'Tomás'] }])))
      expect(repetidos.status).toBe(400)
      nadaEscrito()
    })
  })
})

describe('POST /api/ronda-libre/create — Skins', () => {
  const CANCHA = '33333333-3333-4333-8333-333333333333'
  const reglas = (over: Partial<ConfigSkins> = {}): ConfigSkins => ({ ...CONFIG_SKINS_POR_DEFECTO, modo: 'gross', ...over })
  const skins = (over: Record<string, unknown> = {}) => payload({
    course_id: CANCHA, formato_juego: 'skins', equipos: undefined,
    jugadores: [jugador('Juanjo', CREADOR_ID), jugador('Nico'), jugador('Pedro')],
    reglas_juego: reglas(), ...over,
  })
  const rondaInsertada = () => escrituras('rondas_libres')[0]?.payload as Record<string, unknown> | undefined
  const filasJugadores = () => escrituras('ronda_libre_jugadores')[0]?.payload as Array<{ id?: string; nombre: string }>
  const nadaInsertado = () => expect(llamadas.filter(l => l.op === 'insert')).toHaveLength(0)

  it('sin permiso recibe 403 y no se crea nada', async () => {
    const res = await POST(req(skins()))
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('Skins todavía no está disponible para tu cuenta.')
    nadaInsertado()
  })

  it('interruptor cerrado: 403 también para un admin, sin crear nada; abierto, el mismo pedido crea', async () => {
    esAdminElCreador = true
    interruptorSkins.abierto = false
    try {
      const cerrado = await POST(req(skins()))
      expect(cerrado.status).toBe(403)
      expect((await cerrado.json()).error).toBe('Skins todavía no está disponible.')
      nadaInsertado()
    } finally {
      interruptorSkins.abierto = true
    }
    expect((await POST(req(skins()))).status).toBe(200)
  })

  it('sobre la ficha manual archivada, los hoyos y el rating del congelado salen de la VARONES vigente (LB-21)', async () => {
    esAdminElCreador = true
    const { resolverHoyosDeLaRonda } = await import('@/lib/data/course-holes')
    vi.mocked(resolverHoyosDeLaRonda).mockClear(); vi.mocked(resolverCourseData).mockClear()
    const res = await POST(req(skins({ course_id: MANUAL_ARCHIVADA, modo_juego: 'neto', reglas_juego: reglas({ modo: 'neto' }) })))
    expect(res.status).toBe(200)
    expect(rondaInsertada()?.course_id).toBe(VARONES)
    const hoyos = vi.mocked(resolverHoyosDeLaRonda).mock.calls.map(c => c[1])
    expect(hoyos.length).toBeGreaterThan(0)
    expect(hoyos.every(c => c === VARONES)).toBe(true)
    const rating = vi.mocked(resolverCourseData).mock.calls.map(c => c[1])
    expect(rating.length).toBeGreaterThan(0)
    expect(rating.every(c => c === VARONES)).toBe(true)
  })

  it('neto sin rating y slope del tee (lectura vacía): 503, nunca CH aproximado por índice', async () => {
    esAdminElCreador = true
    sinRating = true
    try {
      const res = await POST(req(skins({ modo_juego: 'neto', reglas_juego: reglas({ modo: 'neto' }) })))
      expect(res.status).toBe(503)
      // El tee como se muestra en la app («blanco» del catálogo → «Blanco»), con `teeLabel`.
      expect((await res.json()).error).toMatch(/rating y slope del tee [A-ZÁÉÍÓÚÑ]/)
      nadaInsertado()
      // En gross no se usa: crea igual.
      expect((await POST(req(skins()))).status).toBe(200)
    } finally {
      sinRating = false
    }
  })

  it('con permiso: formato skins, reglas_juego = { config, jugadorIds } y cada fila con el id de su posición', async () => {
    esAdminElCreador = true
    const res = await POST(req(skins({ reglas_juego: reglas({ pozoPorJugador: 20000, puntitos: [{ id: 'sandy', tipo: 'sandy' }] }) })))
    expect(res.status).toBe(200)
    const ronda = rondaInsertada()
    const guardadas = ronda?.reglas_juego as { config: ConfigSkins; jugadorIds: string[] }
    expect(ronda?.formato_juego).toBe('skins')
    expect(guardadas.config).toMatchObject({ version: 1, modo: 'gross', pozoPorJugador: 20000 })
    expect(guardadas.config.puntitos).toEqual([{ id: 'sandy', tipo: 'sandy' }])
    expect(guardadas.jugadorIds).toHaveLength(3)
    expect(filasJugadores().map(f => f.id)).toEqual(guardadas.jugadorIds)
  })

  it('golpes congelados: el creador inserta SIN congelado y el servidor (service_role) lo graba con los golpes de cada uno', async () => {
    esAdminElCreador = true
    const res = await POST(req(skins({ modo_juego: 'neto', reglas_juego: reglas({ modo: 'neto' }) })))
    expect(res.status).toBe(200)
    const insertada = rondaInsertada()?.reglas_juego as Record<string, unknown>
    expect(insertada).not.toHaveProperty('congelado')
    const congelar = llamadas.filter(l => l.tabla === 'rondas_libres' && l.op === 'update')
    expect(congelar).toHaveLength(1)
    expect(congelar[0].admin).toBe(true)
    const { congelado, jugadorIds } = (congelar[0].payload as { reglas_juego: { congelado: { golpes: Record<string, unknown>; hoyos: unknown[] }; jugadorIds: string[] } }).reglas_juego
    expect(Object.keys(congelado.golpes)).toEqual(jugadorIds)
    expect(congelado.hoyos).toHaveLength(18)
  })

  it('repetir un Skins: lo que el cliente mande como congelado/jugadorIds se ignora; la ronda se crea y el servidor congela lo suyo', async () => {
    esAdminElCreador = true
    const forjado = { version: 1, golpes: { x: { courseHandicap: 99 } }, hoyos: [] }
    const res = await POST(req(skins({ reglas_juego: { ...reglas(), congelado: forjado, jugadorIds: ['viejo-1', 'viejo-2'] } })))
    expect(res.status).toBe(200)
    expect(rondaInsertada()?.reglas_juego as Record<string, unknown>).not.toHaveProperty('congelado')
    const update = llamadas.find(l => l.tabla === 'rondas_libres' && l.op === 'update')
    const guardadas = (update?.payload as { reglas_juego: { congelado: { golpes: Record<string, unknown> }; jugadorIds: string[] } }).reglas_juego
    expect(guardadas.jugadorIds).not.toContain('viejo-1')
    expect(Object.keys(guardadas.congelado.golpes)).toEqual(guardadas.jugadorIds)
    expect(guardadas.congelado).not.toEqual(forjado)
  })

  it('si no se pudo grabar lo congelado: 503 y la ronda se deshace (nunca un skins con golpes que se mueven)', async () => {
    esAdminElCreador = true
    fallaCongelado = true
    const res = await POST(req(skins()))
    expect(res.status).toBe(503)
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(1)
  })

  it('si el cliente admin no se puede crear (falta la service key): 503 y la ronda se deshace, no un 500 a medias', async () => {
    esAdminElCreador = true
    adminRevienta = true
    const res = await POST(req(skins()))
    expect(res.status).toBe(503)
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(1)
  })

  // Si alguna de estas no calzara al crear, TODOS los Skins de esa forma quedarían recalculando (P1): recorridos []
  // (la ruta no los guarda: la base los lee null), un jugador sin tee propio (usa el de la ronda), salida por el 10.
  // hoyo_inicio nulo no llega de la ruta: zod lo exige entero 1-18 y la ruta siempre lo inserta.
  it.each([
    ['base', {}, {}],
    ['recorridos [] y un jugador sin tee propio', { recorridos: [] }, { tees: null }],
    ['salida por el 10 y todos sin tee propio', { hoyo_inicio: 10 }, { tees: null, todos: true }],
  ] as const)('lo congelado calza con lo que la ruta REALMENTE inserta (%s), leído como lo leen la tabla y el scorer', async (_n, extra, sinTee) => {
    esAdminElCreador = true
    const conTee = (j: ReturnType<typeof jugador>, i: number) => ('tees' in sinTee && (i === 1 || 'todos' in sinTee) ? { ...j, tees: null } : j)
    const res = await POST(req(skins({
      modo_juego: 'neto', reglas_juego: reglas({ modo: 'neto' }), ...extra,
      jugadores: [{ ...jugador('Juanjo', CREADOR_ID), handicap: 12.4 }, { ...jugador('Nico'), handicap: -2.5 }, { ...jugador('Ross'), handicap: 0 }].map(conTee),
    })))
    expect(res.status).toBe(200)
    const ronda = rondaInsertada() as Record<string, unknown>
    const filas = filasJugadores() as unknown as Array<{ id: string; nombre: string; handicap: number | null; tees: string | null }>
    const update = llamadas.find(l => l.tabla === 'rondas_libres' && l.op === 'update')
    const reglasJuego = (update?.payload as { reglas_juego: { jugadorIds: string[] } }).reglas_juego
    const jugadores = reglasJuego.jugadorIds.map(id => filas.find(f => f.id === id)!)
    const recalcular = vi.fn(async () => { throw new Error('no debió recalcular: lo congelado no calzó') })
    const { origen } = await contextoDelSkinsGuardado({
      reglasJuego,
      ronda: {
        courseId: ronda.course_id as string, holes: ronda.holes as number, hoyoInicio: (ronda.hoyo_inicio as number | null) ?? null,
        recorridos: (ronda.recorridos as string[] | null) ?? null, tees: ronda.tees as string,
        jugadores: jugadores.map(j => ({ indice: j.handicap ?? null, tees: j.tees ?? null })),
        nombres: jugadores.map(j => j.nombre),
      },
      jugadorIds: reglasJuego.jugadorIds,
      recalcular,
    })
    expect(origen).toBe('congelado')
    expect(recalcular).not.toHaveBeenCalled()
  })

  it.each([12.35, -2.45, 12.37])('índice %s (dos decimales: la base lo redondea y lo congelado no calzaría) es 400 sin crear nada', async (indice) => {
    esAdminElCreador = true
    const res = await POST(req(skins({
      modo_juego: 'neto', reglas_juego: reglas({ modo: 'neto' }),
      jugadores: [jugador('Juanjo', CREADOR_ID), { ...jugador('Nico'), handicap: indice }],
    })))
    expect(res.status).toBe(400)
    const { error } = await res.json()
    expect(error).toContain('Nico')
    expect(error).toContain('un decimal')
    nadaInsertado()
  })

  it('neto con un jugador sin índice es 400 con su nombre, sin crear nada', async () => {
    esAdminElCreador = true
    const res = await POST(req(skins({
      modo_juego: 'neto', reglas_juego: reglas({ modo: 'neto' }),
      jugadores: [jugador('Juanjo', CREADOR_ID), { ...jugador('Nico'), handicap: null }],
    })))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('Nico')
    nadaInsertado()
  })

  it('en 9 hoyos el tope de 3 golpes por hoyo se mide con el CH de 9, no con el de 18', async () => {
    esAdminElCreador = true
    // Índices 0 y 54: con el CH de 9 (~27) son 3 golpes por hoyo, justo en el tope → pasa. Con el de 18 (~54)
    // serían 6 por hoyo y bloquearía de más (spec, final).
    const nueve = await POST(req(skins({
      holes: 9, modo_juego: 'neto', reglas_juego: reglas({ modo: 'neto' }),
      jugadores: [{ ...jugador('Juanjo', CREADOR_ID), handicap: 0 }, { ...jugador('Nico'), handicap: 54 }],
    })))
    expect(nueve.status).toBe(200)
  })

  it('las reglas con otro modo que la ronda, o inválidas, son 400', async () => {
    esAdminElCreador = true
    expect((await POST(req(skins({ modo_juego: 'neto' })))).status).toBe(400)
    expect((await POST(req(skins({ reglas_juego: { ...reglas(), pozoPorJugador: -1 } })))).status).toBe(400)
    expect((await POST(req(skins({ reglas_juego: undefined })))).status).toBe(400)
    nadaInsertado()
  })

  it('sin admin_mode, sin cancha del catálogo o en 27 hoyos es 400', async () => {
    esAdminElCreador = true
    expect((await POST(req(skins({ admin_mode: false })))).status).toBe(400)
    expect((await POST(req(skins({ course_id: null })))).status).toBe(400)
    expect((await POST(req(skins({ holes: 27 })))).status).toBe(400)
    nadaInsertado()
  })

  it('si la base no contesta los hoyos es 503 reintentable, nunca un skins validado a ciegas', async () => {
    esAdminElCreador = true
    fallaHoyos = true
    const res = await POST(req(skins()))
    expect(res.status).toBe(503)
    nadaInsertado()
  })
})

describe('POST /api/ronda-libre/create — HCP a mano (vale solo para esta ronda)', () => {
  type Fila = { nombre: string; handicap: number | null; hcp_a_mano?: number; indice_propio?: number | null; perfil_sugerido_id?: string }
  const NICO_ID = '33333333-3333-4333-8333-333333333333'
  const stroke = (jugadores: unknown[]) => payload({ formato_juego: 'stroke_play', equipos: undefined, jugadores })
  const conHcpAMano = { ...jugador('Pedro'), handicap: 9.3, hcp_a_mano: 11, indice_propio: 15.2 }

  it('se graban el HCP escrito y el índice propio; la fila juega con el índice que da el HCP', async () => {
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conHcpAMano])))
    expect(res.status).toBe(200)
    const filas = escrituras('ronda_libre_jugadores')[0].payload as Fila[]
    expect(filas[1]).toMatchObject({ handicap: 9.3, hcp_a_mano: 11, indice_propio: 15.2 })
    expect('hcp_a_mano' in filas[0]).toBe(false)
  })

  it('base sin la migración: se reintenta sin las dos columnas y la ronda se crea igual', async () => {
    const { captureError } = await import('@/lib/error-tracking')
    vi.mocked(captureError).mockClear()
    baseSinHcpAMano = true
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), conHcpAMano])))
    expect(res.status).toBe(200)
    const inserts = escrituras('ronda_libre_jugadores')
    expect(inserts).toHaveLength(2)
    const reintento = inserts[1].payload as Fila[]
    expect(reintento.every(f => !('hcp_a_mano' in f) && !('indice_propio' in f))).toBe(true)
    expect(reintento[1].handicap).toBe(9.3)
    expect(escrituras('rondas_libres', 'delete')).toHaveLength(0)
    expect(captureError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'PGRST204' }),
      expect.objectContaining({ context: 'ronda-libre.create.hcp-a-mano-insert', level: 'warning' }),
    )
  })

  it('base sin la migración y con una cuenta sugerida: no se pierde la sugerencia por la columna ausente', async () => {
    perfilesEnLaBase = [NICO_ID]
    baseSinHcpAMano = true
    const nico = { ...jugador('Nico'), perfil_sugerido_id: NICO_ID, handicap: 9.3, hcp_a_mano: 11, indice_propio: 15.2 }
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), nico])))
    expect(res.status).toBe(200)
    const inserts = escrituras('ronda_libre_jugadores')
    expect(inserts).toHaveLength(2)
    expect((inserts[1].payload as Fila[])[1]).toMatchObject({ perfil_sugerido_id: NICO_ID, handicap: 9.3 })
  })

  it.each([[60], [12.34]])('un índice propio inválido (%s) no impide crear la ronda: se guarda como «no tenía»', async (indice) => {
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), { ...conHcpAMano, indice_propio: indice }])))
    expect(res.status).toBe(200)
    const filas = escrituras('ronda_libre_jugadores')[0].payload as Fila[]
    expect(filas[1]).toMatchObject({ handicap: 9.3, hcp_a_mano: 11, indice_propio: null })
  })

  it('un HCP a mano con decimales no pasa (el HCP es entero)', async () => {
    const res = await POST(req(stroke([jugador('Juanjo', CREADOR_ID), { ...conHcpAMano, hcp_a_mano: 11.5 }])))
    expect(res.status).toBe(400)
    expect(escrituras('ronda_libre_jugadores')).toHaveLength(0)
  })
})
