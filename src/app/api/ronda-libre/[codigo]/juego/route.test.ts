import { SIN_INDICE } from '@/lib/data/ronda-libre-live-api'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { armarReglasGuardadas, crearConfigDePlantilla } from '@/golf/formats/personalizado'
import { CONFIG_SKINS_POR_DEFECTO } from '@/golf/formats/skins'

// GET /api/ronda-libre/[codigo]/juego: ruta + cargador reales (`cargarJuegoDeLaRonda`), base simulada.

const JUAN = '00000000-0000-4000-8000-00000000000a'
const PEDRO = '00000000-0000-4000-8000-00000000000b'
const DIEGO = '00000000-0000-4000-8000-00000000000c'
const TOMAS = '00000000-0000-4000-8000-00000000000d'
const IDS = [JUAN, PEDRO, DIEGO, TOMAS]

let conSesion = true
let formato = 'personalizado'
let reglasJuego: unknown = armarReglasGuardadas({ ...crearConfigDePlantilla('dos_cero_dos'), modo: 'neto' }, IDS)
let marcasGuardadas: unknown[] = []
let cursoId: string | null = null
let jugadoresGuardados: unknown[] = []
const contextoSkins = vi.fn()
vi.mock('@/lib/data/skins-ronda-nueva', async orig => ({
  ...(await orig<typeof import('@/lib/data/skins-ronda-nueva')>()),
  contextoSkinsDeRondaNueva: (...a: unknown[]) => contextoSkins(...a),
}))
const leerIndices = vi.fn()

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: conSesion ? { claims: { sub: JUAN } } : null }) },
  }),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/indices-de-perfil', () => ({ indicesDePerfil: (...a: unknown[]) => leerIndices(...a) }))

// La ronda en vivo con los course handicaps que calcula el servidor con el lector real de índices.
const cargarRondaLibreEnVivo = vi.fn()
vi.mock('@/lib/data/ronda-libre', () => ({ cargarRondaLibreEnVivo: (...a: unknown[]) => cargarRondaLibreEnVivo(...a) }))

const tablasLeidas: string[] = []
function tabla(nombre: string) {
  tablasLeidas.push(nombre)
  const datos: Record<string, unknown> = {
    rondas_libres: {
      id: 'ronda-1', formato_juego: formato, estado: 'en_curso', reglas_juego: reglasJuego,
      course_id: cursoId, holes: 18, hoyo_inicio: 1, recorridos: null, tees: 'blancas',
    },
    ronda_libre_puntitos: marcasGuardadas,
    ronda_libre_retiros: [],
    ronda_libre_jugadores: jugadoresGuardados,
  }
  const resultado = () => ({ data: datos[nombre], error: null })
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order']) b[m] = vi.fn(() => b)
  b.single = vi.fn(async () => resultado())
  b.maybeSingle = vi.fn(async () => resultado())
  b.then = (res: (v: unknown) => void, rej?: (e: unknown) => void) => Promise.resolve(resultado()).then(res, rej)
  return b
}
// `skins_ronda_empezada` (rpc con service_role): lo que responde la base en cada prueba.
let empezadoRpc: { data: unknown; error: unknown } = { data: false, error: null }
const rpc = vi.fn(async () => empezadoRpc)
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({ from: tabla, rpc }) }))

import { GET } from './route'
import { GET as GET_PUBLICO } from './publico/route'

const PAR = Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 1, 4]))
const SI = Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 1, i + 1]))
const llamar = (codigo = 'ABC123') =>
  GET(new Request(`http://test/api/ronda-libre/${codigo}/juego`), { params: Promise.resolve({ codigo }) })

beforeEach(() => {
  conSesion = true
  empezadoRpc = { data: false, error: null }
  formato = 'personalizado'
  marcasGuardadas = []
  cursoId = null
  jugadoresGuardados = []
  contextoSkins.mockReset()
  tablasLeidas.length = 0
  reglasJuego = armarReglasGuardadas({ ...crearConfigDePlantilla('dos_cero_dos'), modo: 'neto' }, IDS)
  cargarRondaLibreEnVivo.mockReset()
  cargarRondaLibreEnVivo.mockImplementation(async () => ({
    status: 'ok',
    ronda: {
      id: 'ronda-1', holes: 18, hoyo_inicio: 1, estado: 'en_curso', formato_juego: formato,
      // TOMAS tiene cuenta (índice del perfil): sin sesión, /live no lo entregaría; /juego sí (lo lee el servidor).
      ronda_libre_jugadores: [TOMAS, JUAN, DIEGO, PEDRO].map(id => ({
        id, scores: { 1: 4 }, user_id: id === TOMAS ? 'cuenta-tomas' : null, handicap: null, handicap_de_inscripcion: null,
      })),
    },
    courseHcpMap: { [JUAN]: 10, [PEDRO]: 14, [DIEGO]: 6, [TOMAS]: 18 },
    displayHcpMap: { [JUAN]: 11, [DIEGO]: 7, [TOMAS]: 19, [PEDRO]: 15 },
    sinIndice: [],
    parMap: PAR,
    siMap: SI,
  }))
})

describe('GET /api/ronda-libre/[codigo]/juego', () => {
  it('sin sesión es 401 y no lee la ronda', async () => {
    conSesion = false
    const res = await llamar()
    expect(res.status).toBe(401)
    expect(cargarRondaLibreEnVivo).not.toHaveBeenCalled()
  })

  it('el neto se calcula con el lector real de índices, no con el mapa vacío de la respuesta pública', async () => {
    await llamar()
    expect(cargarRondaLibreEnVivo).toHaveBeenCalledWith(expect.anything(), 'ABC123', expect.any(Function), { respuestaPublica: false })
  })

  it('hoy la respuesta trae puntos y golpes recibidos por hoyo, sin CH ni índice', async () => {
    const res = await llamar()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toMatch(/no-store/)
    const cuerpo = await res.json()
    expect(Object.keys(cuerpo).sort()).toEqual(['config', 'estado', 'golpesRecibidos', 'hcpAMostrar', 'jugadorIds', 'marcas', 'resultado', 'retiros', 'rondaCerrada'])
    expect(JSON.stringify(cuerpo)).not.toMatch(/courseHandicap|courseHcp|handicapIndex|"indice"|sinIndice/i)
    expect(cuerpo.jugadorIds).toEqual(IDS)
    expect(Object.values(cuerpo.golpesRecibidos[TOMAS] as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(12) // la diferencia con el más bajo (18 − 6), no su CH
  })

  it('una ronda que no es Timba es 404 aunque tenga reglas_juego válidas: ni las lee', async () => {
    formato = 'stroke_play'
    expect((await llamar()).status).toBe(404)
    expect(tablasLeidas).toEqual([])
  })

  describe('skins: lo que el scorer necesita para marcar puntos especiales', () => {
    const reglasSkins = (puntitos: unknown[]) => ({ config: { ...CONFIG_SKINS_POR_DEFECTO, puntitos }, jugadorIds: IDS })

    it('trae los puntos (1 skin cada uno), las marcas en orden y nada de hándicaps; sin cancha, sin tabla', async () => {
      formato = 'skins'
      reglasJuego = reglasSkins([{ id: 'sandy', tipo: 'sandy' }, { id: 'p1', tipo: 'propio', nombre: 'Árbol' }])
      marcasGuardadas = [
        { id: 'm2', jugador_id: PEDRO, hoyo: 3, puntito_id: 'sandy', created_at: '2026-11-25T12:01:00Z' },
        { id: 'm1', jugador_id: JUAN, hoyo: '2', puntito_id: 'p1', created_at: '2026-11-25T12:00:00Z' },
        { id: 'm3', jugador_id: 'ajeno', hoyo: 2, puntito_id: 'sandy', created_at: '2026-11-25T12:02:00Z' },
      ]
      const res = await llamar()
      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toMatch(/no-store/)
      const cuerpo = await res.json()
      expect(cuerpo).toEqual({
        estado: 'ok',
        formato: 'skins',
        config: { puntitos: [{ id: 'sandy', tipo: 'sandy', valor: 1 }, { id: 'p1', tipo: 'propio', nombre: 'Árbol', valor: 1 }] },
        jugadorIds: IDS,
        marcas: [{ jugadorId: JUAN, hoyo: 2, puntitoId: 'p1' }, { jugadorId: PEDRO, hoyo: 3, puntitoId: 'sandy' }],
        retiros: {},
        rondaCerrada: false,
        tabla: null,
        empezado: false,
        pozoPorJugador: CONFIG_SKINS_POR_DEFECTO.pozoPorJugador,
      })
      expect(rpc).toHaveBeenCalledWith('skins_ronda_empezada', expect.objectContaining({ p_ronda_id: expect.any(String) }))
      expect(leerIndices).not.toHaveBeenCalled()
      expect(contextoSkins).not.toHaveBeenCalled()
    })

    it('con la cancha leída trae la tabla en vivo, sin hándicaps; la X sale de fuera_del_hoyo', async () => {
      formato = 'skins'
      cursoId = 'cancha-1'
      reglasJuego = { config: { ...CONFIG_SKINS_POR_DEFECTO, modo: 'gross', pozoPorJugador: 1000 }, jugadorIds: IDS }
      jugadoresGuardados = IDS.map(id => ({
        id, nombre: id, handicap: 12.3, tees: null,
        scores: id === JUAN ? { 1: 3 } : id === TOMAS ? {} : { 1: 4 },
        fuera_del_hoyo: id === TOMAS ? { 1: true } : null,
      }))
      contextoSkins.mockResolvedValue({
        jugadores: IDS.map(id => ({ nombre: id, courseHandicap: 14 })),
        hoyos: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, si: i + 1 })),
      })
      const cuerpo = await (await llamar()).json()
      expect(contextoSkins.mock.calls[0][1]).toMatchObject({ courseId: 'cancha-1', modo: 'gross', holes: 18 })
      expect(cuerpo.tabla.hoyos[0]).toMatchObject({ numero: 1, estado: 'ganado', ganador: JUAN, mejor: 3 })
      expect(cuerpo.tabla.hoyos[1]).toMatchObject({ numero: 2, estado: 'por_jugar' })
      expect(cuerpo.tabla).toMatchObject({ plata: 'estimada', pozoTotal: 4000, enJuego: { hoyo: 2, valor: 1 } })
      expect(cuerpo.tabla.filas[0]).toMatchObject({ jugadorId: JUAN, skins: 1, cobra: 4000 })
      expect(JSON.stringify(cuerpo)).not.toMatch(/12\.3|courseHandicap|handicap/i)
      // El espectador sin sesión ve lo mismo, cacheado en el CDN.
      const publico = await GET_PUBLICO(new Request('http://test/api/ronda-libre/ABC123/juego/publico'), { params: Promise.resolve({ codigo: 'ABC123' }) })
      expect(publico.status).toBe(200)
      expect(await publico.json()).toEqual(cuerpo)
    })

    it('si no se puede leer la cancha es un error (503 no-store), nunca una vista sin tabla cacheada en el CDN', async () => {
      formato = 'skins'
      cursoId = 'cancha-1'
      reglasJuego = reglasSkins([])
      jugadoresGuardados = IDS.map(id => ({ id, nombre: id, handicap: 10, tees: null, scores: {}, fuera_del_hoyo: null }))
      contextoSkins.mockRejectedValue(new Error('sin señal'))
      const privado = await llamar()
      expect(privado.status).toBe(503)
      const publico = await GET_PUBLICO(new Request('http://test/api/ronda-libre/ABC123/juego/publico'), { params: Promise.resolve({ codigo: 'ABC123' }) })
      expect(publico.status).toBe(503)
      expect(publico.headers.get('cache-control')).toMatch(/no-store/)
      expect(publico.headers.get('vercel-cdn-cache-control')).toBeNull()
    })

    it('empezado sale de skins_ronda_empezada; si la lectura falla, cuenta como empezado (el botón Editar se esconde)', async () => {
      formato = 'skins'
      reglasJuego = reglasSkins([])
      empezadoRpc = { data: true, error: null }
      expect(await (await llamar()).json()).toMatchObject({ estado: 'ok', empezado: true })
      empezadoRpc = { data: null, error: { message: 'sin señal', code: '' } }
      expect(await (await llamar()).json()).toMatchObject({ estado: 'ok', empezado: true })
      empezadoRpc = { data: false, error: null }
      expect(await (await llamar()).json()).toMatchObject({ estado: 'ok', empezado: false })
    })

    it('reglas del skins ilegibles: sin_juego, sin leer marcas', async () => {
      formato = 'skins'
      reglasJuego = { config: { version: 99 }, jugadorIds: IDS }
      const res = await llamar()
      expect(await res.json()).toEqual({ estado: 'sin_juego', motivo: 'reglas_invalidas', rondaCerrada: false })
      expect(tablasLeidas).toEqual(['rondas_libres'])
    })

    it('la ruta pública también responde el skins (el link del espectador)', async () => {
      formato = 'skins'
      reglasJuego = reglasSkins([])
      const res = await GET_PUBLICO(new Request('http://test/api/ronda-libre/ABC123/juego/publico'), { params: Promise.resolve({ codigo: 'ABC123' }) })
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ estado: 'ok', formato: 'skins' })
    })
  })

  it('reglas_juego inválido no calcula: estado sin_juego con el motivo', async () => {
    reglasJuego = null
    const cuerpo = await (await llamar()).json()
    expect(cuerpo).toEqual({ estado: 'sin_juego', motivo: 'reglas_invalidas', rondaCerrada: false })
  })

  it('un código con caracteres raros es 404 sin tocar la base', async () => {
    expect((await llamar('a b')).status).toBe(404)
    expect(cargarRondaLibreEnVivo).not.toHaveBeenCalled()
  })
})

// Decisión de Juanjo (17-nov): el link sin sesión muestra el juego en vivo y el resultado, con puntos. Desde el 18-nov
// ("en la Timba el anónimo ve todo") también el HCP de 18 a mostrar, solo en neto.
describe('GET /api/ronda-libre/[codigo]/juego/publico', () => {
  const llamarPublico = (codigo = 'ABC123', query = '') =>
    GET_PUBLICO(new Request(`http://test/api/ronda-libre/${codigo}/juego/publico${query}`), { params: Promise.resolve({ codigo }) })

  it('el HCP de 18 a mostrar viaja para TODO visor (scorer, jugador con sesión y anónimo), la marca de sin índice si no tiene índice', async () => {
    // PEDRO sin índice (con alguno sin hándicap el neto va como gross: aquí solo importa el HCP a mostrar).
    const base = cargarRondaLibreEnVivo.getMockImplementation()!
    cargarRondaLibreEnVivo.mockImplementation(async (...a: unknown[]) => ({ ...(await base(...a)), sinIndice: [PEDRO] }))
    const conSesionCuerpo = await (await llamar()).json()
    conSesion = false
    const anonimo = await (await llamarPublico()).json()
    const esperado = { [TOMAS]: 19, [JUAN]: 11, [DIEGO]: 7, [PEDRO]: SIN_INDICE }
    expect(conSesionCuerpo.hcpAMostrar).toEqual(esperado)
    expect(anonimo.hcpAMostrar).toEqual(esperado)
  })

  it('en una Timba gross el HCP no viaja por ninguna de las dos rutas (todos null)', async () => {
    reglasJuego = armarReglasGuardadas({ ...crearConfigDePlantilla('dos_cero_dos'), modo: 'gross' }, IDS)
    const conSesionCuerpo = await (await llamar()).json()
    conSesion = false
    const anonimo = await (await llamarPublico()).json()
    const todosNull = { [TOMAS]: null, [JUAN]: null, [DIEGO]: null, [PEDRO]: null }
    expect(conSesionCuerpo.hcpAMostrar).toEqual(todosNull)
    expect(anonimo.hcpAMostrar).toEqual(todosNull)
  })

  it('sin sesión entrega el mismo cuerpo que /juego (sin CH ni índice), cacheado en el CDN', async () => {
    conSesion = false
    const res = await llamarPublico()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate')
    expect(res.headers.get('vercel-cdn-cache-control')).toMatch(/max-age=10/)
    const cuerpo = await res.json()
    conSesion = true
    const privado = await (await llamar()).json()
    expect(cuerpo).toEqual(privado)
    expect(JSON.stringify(cuerpo)).not.toMatch(/courseHandicap|courseHcp|handicapIndex|"indice"|sinIndice/i)
  })

  it('el neto también sale del lector real de índices (nunca del mapa vacío de /live)', async () => {
    await llamarPublico()
    expect(cargarRondaLibreEnVivo).toHaveBeenCalledWith(expect.anything(), 'ABC123', expect.any(Function), { respuestaPublica: false })
  })

  it('un query string es 400 sin tocar la base (saltaría el CDN)', async () => {
    const res = await llamarPublico('ABC123', '?x=1')
    expect(res.status).toBe(400)
    expect(cargarRondaLibreEnVivo).not.toHaveBeenCalled()
  })

  it('una ronda que no es Timba es 404', async () => {
    formato = 'stroke_play'
    expect((await llamarPublico()).status).toBe(404)
    expect(tablasLeidas).toEqual([])
  })

  it('un error de la base nunca va al CDN', async () => {
    cargarRondaLibreEnVivo.mockImplementation(async () => ({ status: 'error' }))
    const res = await llamarPublico()
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toMatch(/no-store/)
    expect(res.headers.get('vercel-cdn-cache-control')).toBeNull()
  })
})
