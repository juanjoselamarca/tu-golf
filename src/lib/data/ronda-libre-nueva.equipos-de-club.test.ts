import { describe, it, expect, vi } from 'vitest'
import { equiposDeClubDeLaRonda, fetchRondasRecientes } from './ronda-libre-nueva'

const respuesta = vi.hoisted(() => ({ actual: { data: null as unknown, error: null as unknown } }))
const captureError = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@/lib/error-tracking', () => ({ captureError }))
// La revalidación de la cancha (LB-21) tiene sus propias pruebas (ronda-libre-nueva.repetir-cancha.test.ts):
// acá la base de canchas "falla" y el id queda como estaba.
vi.mock('@/lib/data/courses', () => ({ canchaCanonica: async () => null }))
const columnasPedidas = vi.hoisted(() => ({ actual: '' }))
const generoDelCreador = vi.hoisted(() => ({ actual: null as string | null }))
vi.mock('@/lib/data/perfil', () => ({ leerGeneroDelPerfil: async () => generoDelCreador.actual }))
vi.mock('@/lib/supabase', () => {
  // Cadena de PostgREST: cada paso devuelve la misma consulta; el await entrega la respuesta.
  const consulta: Record<string, unknown> = {}
  for (const m of ['from', 'eq', 'order', 'limit']) consulta[m] = () => consulta
  consulta.select = (columnas: string) => { columnasPedidas.actual = columnas; return consulta }
  consulta.then = (ok: (r: unknown) => unknown) => Promise.resolve(respuesta.actual).then(ok)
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
  it('con error de la consulta (p. ej. el embed de equipos) lo reporta y la pantalla sigue sin el atajo', async () => {
    respuesta.actual = { data: null, error: { code: '42703', message: 'column handicap_origen does not exist' } }
    expect(await fetchRondasRecientes('u1')).toEqual([])
    expect(captureError).toHaveBeenCalledWith(respuesta.actual.error, expect.objectContaining({ context: 'ronda-libre-nueva.rondas-recientes' }))
  })

  it('sin error ni filas: lista vacía y nada que reportar', async () => {
    captureError.mockClear()
    respuesta.actual = { data: [], error: null }
    expect(await fetchRondasRecientes('u1')).toEqual([])
    expect(captureError).not.toHaveBeenCalled()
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
    const [r] = await fetchRondasRecientes('u1')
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
    expect((await fetchRondasRecientes('u1')).map(r => r.skins)).toEqual([null, null])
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
    const [r] = await fetchRondasRecientes('u1')
    expect(r.tees).toBe('blanco')
    expect(r.jugadores.map(j => j.tees)).toEqual([null, 'rojo', 'azul'])
  })

  it('creadora dama (o sin género): se repite tal cual', async () => {
    for (const g of ['F', null]) {
      generoDelCreador.actual = g
      respuesta.actual = { data: [fila('rojo', [{ user_id: 'u1', tees: 'rojo' }])], error: null }
      const [r] = await fetchRondasRecientes('u1')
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
      expect((await fetchRondasRecientes('u1'))[0].cancha).toEqual(LAS_BRISAS)
    }
  })

  it('sin ficha (cancha borrada o sin permiso): el nombre guardado', async () => {
    for (const f of [null, []]) {
      respuesta.actual = { data: [fila(f)], error: null }
      expect((await fetchRondasRecientes('u1'))[0].cancha).toEqual({ club: 'Sur - Norte', recorrido: null })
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
    expect((await fetchRondasRecientes('u1')).map(r => r.recorridos)).toEqual([['Sur'], ['Norte', 'Este'], [], []])
    expect(columnasPedidas.actual).toContain('recorridos')
  })
})
