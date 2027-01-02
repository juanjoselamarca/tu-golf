import { describe, it, expect, vi } from 'vitest'
import { equiposDeClubDeLaRonda, fetchRondasRecientes, fetchYaCreoUnaRonda } from './ronda-libre-nueva'

const respuesta = vi.hoisted(() => ({ actual: { data: null as unknown, error: null as unknown }, cola: [] as Array<{ data: unknown; error: unknown }> }))
const captureError = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@/lib/error-tracking', () => ({ captureError }))
// La revalidación de la cancha (LB-21) tiene sus propias pruebas (ronda-libre-nueva.repetir-cancha.test.ts):
// acá la base de canchas "falla" y el id queda como estaba.
vi.mock('@/lib/data/courses', () => ({ canchaCanonica: async () => null }))
const columnasPedidas = vi.hoisted(() => ({ actual: '', todas: [] as string[] }))
const generoDelCreador = vi.hoisted(() => ({ actual: null as string | null }))
vi.mock('@/lib/data/perfil', () => ({ leerGeneroDelPerfil: async () => generoDelCreador.actual }))
const pasos = vi.hoisted(() => ({ todos: [] as unknown[][] }))
const perfilesPedidos = vi.hoisted(() => ({ ids: null as string[] | null, respuesta: { data: [] as unknown, error: null as unknown } }))
vi.mock('@/lib/supabase', () => {
  // Cadena de PostgREST: cada paso devuelve la misma consulta; el await entrega la respuesta.
  const consulta: Record<string, unknown> = {}
  for (const m of ['from', 'eq', 'order', 'limit']) consulta[m] = (...args: unknown[]) => { pasos.todos.push([m, ...args]); return consulta }
  // `profiles` (el género de los rivales con cuenta) tiene su propia respuesta: no gasta la de la ronda.
  const perfiles = { select: () => ({ in: async (_: string, ids: string[]) => { perfilesPedidos.ids = ids; return perfilesPedidos.respuesta } }) }
  consulta.from = (tabla: string) => { pasos.todos.push(['from', tabla]); return tabla === 'profiles' ? perfiles : consulta }
  consulta.select = (columnas: string) => { columnasPedidas.actual = columnas; columnasPedidas.todas.push(columnas); return consulta }
  // `cola`: respuestas en orden (una por consulta); vacía = siempre `actual`.
  consulta.then = (ok: (r: unknown) => unknown) => Promise.resolve(respuesta.cola.shift() ?? respuesta.actual).then(ok)
  return { createClient: () => consulta }
})

describe('equiposDeClubDeLaRonda — repetir una ronda de scramble rápido', () => {
  it('devuelve los nombres en orden si todos los equipos son de club', () => {
    expect(equiposDeClubDeLaRonda([
      { nombre: 'Los Tigres', handicap_origen: 'club' },
      { nombre: 'Equipo 2', handicap_origen: 'club' },
    ])).toEqual(['Los Tigres', 'Equipo 2'])
  })

  it('una ronda con jugadores (o sin equipos) no es de club', () => {
    expect(equiposDeClubDeLaRonda([{ nombre: 'Equipo 1', handicap_origen: 'calculado' }])).toBeNull()
    expect(equiposDeClubDeLaRonda([])).toBeNull()
    expect(equiposDeClubDeLaRonda(null)).toBeNull()
    expect(equiposDeClubDeLaRonda(undefined)).toBeNull()
  })

  it('una mezcla (no debería existir) no se repite como de club', () => {
    expect(equiposDeClubDeLaRonda([
      { nombre: 'Los Tigres', handicap_origen: 'club' },
      { nombre: 'Equipo 2', handicap_origen: 'calculado' },
    ])).toBeNull()
  })
})

describe('fetchRondasRecientes — un error no se calla', () => {
  it('con error de la consulta (p. ej. el embed de equipos) lo reporta y devuelve null: no saberlo no es «no tiene rondas»', async () => {
    respuesta.actual = { data: null, error: { code: '42703', message: 'column handicap_origen does not exist' } }
    expect(await fetchRondasRecientes('u1'))!.toBeNull()
    expect(captureError).toHaveBeenCalledWith(respuesta.actual.error, expect.objectContaining({ context: 'ronda-libre-nueva.rondas-recientes' }))
  })

  it('sin error ni filas: lista vacía y nada que reportar', async () => {
    captureError.mockClear()
    respuesta.actual = { data: [], error: null }
    expect(await fetchRondasRecientes('u1'))!.toEqual([])
    expect(captureError).not.toHaveBeenCalled()
  })
})

describe('fetchYaCreoUnaRonda', () => {
  it('una ronda suya en cualquier estado basta', async () => {
    pasos.todos = []
    respuesta.actual = { data: [{ id: 'r1' }], error: null }
    expect(await fetchYaCreoUnaRonda('u1')).toBe(true)
    // Solo filtra por creador: una en curso o abandonada también es haber creado una ronda.
    expect(pasos.todos).toEqual([['from', 'rondas_libres'], ['eq', 'creador_id', 'u1'], ['limit', 1]])
  })

  it('sin ninguna, no', async () => {
    respuesta.actual = { data: [], error: null }
    expect(await fetchYaCreoUnaRonda('u1')).toBe(false)
  })

  it('si la lectura falla LANZA: no saberlo no es «nunca creó una»', async () => {
    respuesta.actual = { data: null, error: { code: '57014', message: 'timeout' } }
    await expect(fetchYaCreoUnaRonda('u1')).rejects.toEqual(respuesta.actual.error)
  })
})

describe('fetchRondasRecientes — el género de los rivales con cuenta', () => {
  const conJugadores = (ids: Array<string | null>) => ({ data: [{
    course_name: 'Los Leones', course_id: 'c1', tees: 'blanco', holes: 18, formato_juego: 'stroke_play', modo_juego: 'gross', fecha: '2026-11-20',
    ronda_equipos: [], ronda_libre_jugadores: ids.map((user_id, i) => ({ nombre: `J${i}`, user_id, handicap: 10, tees: null })),
  }], error: null })

  it('se lee una vez por cuenta, sin el creador; un invitado queda sin género', async () => {
    respuesta.actual = conJugadores(['u1', 'u2', null, 'u2'])
    perfilesPedidos.respuesta = { data: [{ id: 'u2', genero: 'M' }], error: null }
    const [r] = (await fetchRondasRecientes('u1'))!
    expect(perfilesPedidos.ids).toEqual(['u2'])
    expect(r.jugadores.map(x => x.genero)).toEqual([null, 'M', null, 'M'])
  })

  it('sin rivales con cuenta no se consulta', async () => {
    perfilesPedidos.ids = null
    respuesta.actual = conJugadores(['u1', null])
    await fetchRondasRecientes('u1')
    expect(perfilesPedidos.ids).toBeNull()
  })

  it('si falla se reporta y las rondas llegan igual, sin adivinar el género', async () => {
    captureError.mockClear()
    respuesta.actual = conJugadores(['u1', 'u2'])
    perfilesPedidos.respuesta = { data: null, error: { code: '42501', message: 'permission denied' } }
    const [r] = (await fetchRondasRecientes('u1'))!
    expect(r.jugadores.map(x => x.genero)).toEqual([null, null])
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'ronda-libre-nueva.genero-de-rivales' }))
    perfilesPedidos.respuesta = { data: [], error: null }
  })
})

describe('fetchRondasRecientes — repetir un Skins', () => {
  const fila = (over: Record<string, unknown>) => ({
    course_name: 'Los Leones', course_id: 'c1', tees: 'blanco', holes: 18, modo_juego: 'gross', fecha: '2026-11-20',
    ronda_libre_jugadores: [], ronda_equipos: [], ...over,
  })
  const config = {
    version: 1, modo: 'gross', hcpPct: 100, empateUltimoHoyo: 'repartir', validacion: true, pozoPorJugador: 10_000,
    puntitos: [{ id: 'p1', tipo: 'greenie' }],
  }

  it('trae las reglas del Skins para repetirlo igual (sin los ids de la ronda vieja)', async () => {
    respuesta.actual = { data: [fila({ formato_juego: 'skins', reglas_juego: { config, jugadorIds: ['x', 'y'] } })], error: null }
    const [r] = (await fetchRondasRecientes('u1'))!
    expect(r.skins).toEqual(config)
  })

  it('otra ronda, o un Skins con reglas ilegibles: sin reglas (se repite la ronda individual)', async () => {
    respuesta.actual = {
      data: [
        fila({ formato_juego: 'stroke_play', reglas_juego: { config, jugadorIds: [] } }),
        fila({ formato_juego: 'skins', reglas_juego: { config: { ...config, modo: 'raro' }, jugadorIds: [] } }),
      ],
      error: null,
    }
    expect((await fetchRondasRecientes('u1'))!.map(r => r.skins)).toEqual([null, null])
  })
})

describe('fetchRondasRecientes — repetir no hereda el rojo a un varón (el rojo es solo de damas)', () => {
  const fila = (tees: string, jugadores: Array<{ user_id: string | null; tees: string | null }>) => ({
    course_name: 'Los Leones', course_id: 'c1', tees, holes: 18, modo_juego: 'gross', fecha: '2026-11-20', formato_juego: 'stroke_play',
    ronda_libre_jugadores: jugadores.map((j, i) => ({ nombre: `J${i}`, handicap_index: 10, orden: i, ...j })), ronda_equipos: [],
  })

  it('creador varón: el tee de la ronda pasa al sugerido y su rojo propio queda sin tee; el rojo de una jugadora se respeta', async () => {
    generoDelCreador.actual = 'M'
    respuesta.actual = { data: [fila('rojo', [{ user_id: 'u1', tees: 'rojo' }, { user_id: 'u2', tees: 'rojo' }, { user_id: null, tees: 'azul' }])], error: null }
    const [r] = (await fetchRondasRecientes('u1'))!
    expect(r.tees).toBe('blanco')
    expect(r.jugadores.map(j => j.tees)).toEqual([null, 'rojo', 'azul'])
  })

  it('creadora dama (o sin género): se repite tal cual', async () => {
    for (const g of ['F', null]) {
      generoDelCreador.actual = g
      respuesta.actual = { data: [fila('rojo', [{ user_id: 'u1', tees: 'rojo' }])], error: null }
      const [r] = (await fetchRondasRecientes('u1'))!
      expect(r.tees).toBe('rojo')
      expect(r.jugadores[0].tees).toBe('rojo')
    }
    generoDelCreador.actual = null
  })
})

// Rondas reales de prod guardadas solo con el recorrido: el club sale de la ficha de la cancha.
describe('fetchRondasRecientes — el club sale de la ficha, no del nombre guardado', () => {
  const ficha = { nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (DAMAS)', fedegolf_club_id: 16 }
  const fila = (f: unknown) => ({
    course_name: 'Sur - Norte', course_id: 'c1', ficha: f, tees: 'blanco', holes: 18, modo_juego: 'gross', fecha: '2026-11-20',
    formato_juego: 'stroke_play', ronda_libre_jugadores: [], ronda_equipos: [],
  })
  const LAS_BRISAS = { club: 'C.G. Las Brisas De Santo Domingo', recorrido: 'Sur - Norte' }

  it('pide la ficha embebida por la relación de course_id', async () => {
    respuesta.actual = { data: [], error: null }
    await fetchRondasRecientes('u1')
    expect(columnasPedidas.actual).toContain('ficha:courses!rondas_libres_course_id_fkey(nombre, fedegolf_club_id)')
  })

  it('la ficha como objeto o como lista de uno da el mismo club', async () => {
    for (const f of [ficha, [ficha]]) {
      respuesta.actual = { data: [fila(f)], error: null }
      expect((await fetchRondasRecientes('u1'))![0].cancha).toEqual(LAS_BRISAS)
    }
  })

  it('sin ficha (cancha borrada o sin permiso): el nombre guardado', async () => {
    for (const f of [null, []]) {
      respuesta.actual = { data: [fila(f)], error: null }
      expect((await fetchRondasRecientes('u1'))![0].cancha).toEqual({ club: 'Sur - Norte', recorrido: null })
    }
  })
})

describe('fetchRondasRecientes — los nueves de una cancha de recorridos', () => {
  const fila = (over: Record<string, unknown>) => ({
    course_name: 'Brisas', course_id: 'c1', tees: 'blanco', holes: 9, hoyo_inicio: 1, modo_juego: 'gross',
    fecha: '2026-11-20', ronda_libre_jugadores: [], ronda_equipos: [], ...over,
  })

  it('los pide y los trae en orden; sin recorridos (o algo ilegible) queda vacío', async () => {
    respuesta.actual = {
      data: [fila({ recorridos: ['Sur'] }), fila({ recorridos: ['Norte', 'Este'] }), fila({ recorridos: null }), fila({ recorridos: 'Sur' })],
      error: null,
    }
    expect((await fetchRondasRecientes('u1'))!.map(r => r.recorridos)).toEqual([['Sur'], ['Norte', 'Este'], [], []])
    expect(columnasPedidas.actual).toContain('recorridos')
  })
})

describe('fetchRondasRecientes — el HCP a mano vale solo para su ronda', () => {
  const ronda = (jugadores: unknown[]) => ({
    course_name: 'Los Leones', course_id: 'c1', tees: 'blanco', holes: 18, modo_juego: 'neto', fecha: '2026-12-30',
    ronda_libre_jugadores: jugadores, ronda_equipos: [],
  })

  it('repetir y sugerir usan el índice propio, no el que dio el HCP escrito', async () => {
    columnasPedidas.todas = []
    respuesta.actual = {
      data: [ronda([
        { nombre: 'Pedro', user_id: null, handicap: 9.3, tees: 'blanco', hcp_a_mano: 11, indice_propio: 15.2 },
        { nombre: 'Ana', user_id: null, handicap: 7.1, tees: 'blanco', hcp_a_mano: 9, indice_propio: null },
        { nombre: 'Luis', user_id: null, handicap: 20.4, tees: 'blanco', hcp_a_mano: null, indice_propio: null },
      ])],
      error: null,
    }
    const [r] = (await fetchRondasRecientes('u1'))!
    expect(r.jugadores.map(j => [j.nombre, j.handicap])).toEqual([['Pedro', 15.2], ['Ana', null], ['Luis', 20.4]])
    expect(columnasPedidas.todas[0]).toContain('hcp_a_mano, indice_propio')
  })

  it('base sin la migración: vuelve a leer sin esas columnas y repite como antes', async () => {
    captureError.mockClear()
    columnasPedidas.todas = []
    respuesta.cola = [
      { data: null, error: { code: '42703', message: 'column ronda_libre_jugadores_1.hcp_a_mano does not exist' } },
      { data: [ronda([{ nombre: 'Pedro', user_id: null, handicap: 9.3, tees: 'blanco' }])], error: null },
    ]
    const [r] = (await fetchRondasRecientes('u1'))!
    expect(r.jugadores[0].handicap).toBe(9.3)
    expect(columnasPedidas.todas).toHaveLength(2)
    expect(columnasPedidas.todas[1]).not.toContain('hcp_a_mano')
    expect(captureError).not.toHaveBeenCalled()
  })
})
