import { describe, it, expect, vi } from 'vitest'
import {
  COLUMNAS_RONDA_SCORER,
  COLUMNAS_RONDA_SCORER_CON_REGLAS,
  COLUMNAS_RONDA_SCORER_SIN_ANOTADOR,
  COLUMNAS_RONDA_SCORER_SIN_SELLO,
  COLUMNAS_DEL_ANOTADOR,
  fetchRondaLibreParaScorer,
  hoyosPorDefecto,
  cargarHoyosDelScorer,
  resolverHandicapsDelScorer,
  fetchEquiposDelScorer,
  tarjetasDesdeLaRonda,
  esperaParaReleerLaEscala,
} from './ronda-libre-scorer'
import { leerIndicesDelCliente } from './indices-de-perfil-lectura'
import { ANON_COLUMN_SELECT } from '@/__tests__/helpers/migration-sql'
import { readFileSync } from 'node:fs'
import path from 'node:path'

vi.mock('@/golf/core/course-handicap', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/golf/core/course-handicap')>()
  return {
    ...real,
    cargarCourseData: vi.fn(async (_c: unknown, tee: string) => ({ tee })),
    resolverCourseData: vi.fn(async (_sb: unknown, _c: unknown, tee: string) => ({ tee })),
    resolverCourseHandicap: vi.fn((index: number) => Math.round(index)),
    resolverHandicapDisplayDeRonda: vi.fn(async (index: number) => Math.round(index) + 100),
  }
})

const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))

type Cadena = Array<[string, unknown[]]>

function fakeSupabase(porTabla: Record<string, { data?: unknown; error?: unknown } | ((cadena: Cadena) => { data?: unknown; error?: unknown })>) {
  const llamadas: Array<{ tabla: string; cadena: Cadena }> = []
  return {
    llamadas,
    from(tabla: string) {
      const cadena: Cadena = []
      llamadas.push({ tabla, cadena })
      const resolver = () => {
        const r = porTabla[tabla]
        return { data: null, error: null, ...(typeof r === 'function' ? r(cadena) : (r ?? {})) }
      }
      const proxy: Record<string, unknown> = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') return (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(res, rej)
          return (...args: unknown[]) => { cadena.push([String(prop), args]); return proxy }
        },
      })
      return proxy
    },
  }
}

/** Cancha de 9 hoyos: par 36, SI 1..9, yardajes verificados. */
/** Ronda que no es match play: no lee la tabla de SI del match. */
const SIN_MATCH = { id: 'r1', formato_juego: 'stroke_play', modo_juego: 'neto' } as const

const CATALOGO_9 = Array.from({ length: 9 }, (_, i) => ({
  numero: i + 1, par: i === 2 ? 3 : i === 3 ? 5 : 4, stroke_index: i + 1, recorrido: null,
  yardaje_negras: 400 + i, yardaje_azul: 380 + i, yardaje_blanco: 360 + i, yardaje_rojo: 300 + i, yardaje_verificado_at: '2026-01-01',
}))

describe('fetchRondaLibreParaScorer', () => {
  it('pide las columnas canónicas (incluye es_demo, que al scorer individual le faltaba)', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: { id: 'r1', codigo: 'ABC' } } })
    const r = await fetchRondaLibreParaScorer(sb as never, 'ABC')
    expect(r.estado).toBe('ok')
    expect(r.estado === 'ok' && r.ronda.id).toBe('r1')
    // Más la tabla de puntos de la tarjeta (`tablaStablefordDeLaRonda`).
    expect(sb.llamadas[0].cadena[0]).toEqual(['select', [`${COLUMNAS_RONDA_SCORER}, stableford_points`]])
    expect(COLUMNAS_RONDA_SCORER).toContain('es_demo')
    // `creador_id`: la UI sólo ofrece "Descartar ronda" al creador (puedeDescartarRonda).
    expect(COLUMNAS_RONDA_SCORER).toContain('creador_id')
    expect(COLUMNAS_RONDA_SCORER).toContain('ronda_libre_jugadores(id, nombre, user_id, scores, handicap, handicap_de_inscripcion, tees)')
  })
  it('base sin rondas_libres.stableford_points: relee sin ella y la tarjeta abre igual (la oficial)', async () => {
    let n = 0
    const sb = fakeSupabase({
      rondas_libres: () => (++n === 1
        ? { error: { code: '42703', message: 'column rondas_libres.stableford_points does not exist' } }
        : { data: { id: 'r1', codigo: 'ABC' } }),
    })
    const r = await fetchRondaLibreParaScorer(sb as never, 'ABC')
    expect(r.estado).toBe('ok')
    expect(sb.llamadas[1].cadena[0]).toEqual(['select', [COLUMNAS_RONDA_SCORER]])
  })
  it('con la tabla en la base, la ronda la trae', async () => {
    const tabla = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 }
    const sb = fakeSupabase({ rondas_libres: { data: { id: 'r1', codigo: 'ABC', stableford_points: tabla } } })
    const r = await fetchRondaLibreParaScorer(sb as never, 'ABC')
    expect(r.estado === 'ok' && r.ronda.stableford_points).toEqual(tabla)
  })
  it('no_existe sólo cuando PostgREST dice que no hay fila (PGRST116)', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: null, error: { code: 'PGRST116', message: 'no rows' } } })
    expect((await fetchRondaLibreParaScorer(sb as never, 'X')).estado).toBe('no_existe')
  })
  it('sin_conexion ante un error del servidor: NUNCA se trata como "no existe" (caída 04-oct: el scorer te mandaba al dashboard)', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } } })
    expect((await fetchRondaLibreParaScorer(sb as never, 'X')).estado).toBe('sin_conexion')
  })
  it('sin_conexion si el fetch revienta (red caída)', async () => {
    const sb = { from: () => { throw new TypeError('Failed to fetch') } }
    expect((await fetchRondaLibreParaScorer(sb as never, 'X')).estado).toBe('sin_conexion')
  })
  /** Consulta que no contesta nunca y registra la señal que le ataron (`.abortSignal`). */
  const colgada = (senales: AbortSignal[]) => {
    const q: Record<string, unknown> = {}
    q.select = () => q
    q.eq = () => q
    q.abortSignal = (s: AbortSignal) => { senales.push(s); return q }
    q.single = () => new Promise(() => {})
    return { from: () => q }
  }
  it('sin_conexion si el servidor no responde dentro del plazo, y la lectura vencida se CANCELA', async () => {
    vi.useFakeTimers()
    const senales: AbortSignal[] = []
    const p = fetchRondaLibreParaScorer(colgada(senales) as never, 'X')
    await vi.advanceTimersByTimeAsync(15_000)
    expect((await p).estado).toBe('sin_conexion')
    expect(senales).toHaveLength(1)
    expect(senales[0].aborted).toBe(true)
    vi.useRealTimers()
  })
  it('la señal del que llama corta la lectura (sin_conexion, nunca no_existe)', async () => {
    const senales: AbortSignal[] = []
    const control = new AbortController()
    const p = fetchRondaLibreParaScorer(colgada(senales) as never, 'X', { signal: control.signal })
    control.abort()
    expect((await p).estado).toBe('sin_conexion')
    expect(senales[0].aborted).toBe(true)
  })
})

describe('cargarHoyosDelScorer', () => {
  it('sin cancha: par 4, SI = número, sin yardaje, par estándar', async () => {
    const sb = fakeSupabase({})
    const r = await cargarHoyosDelScorer(sb as never, { ...SIN_MATCH, course_id: null, recorridos: null, holes: 9, tees: 'azul' })
    expect(r).toEqual(hoyosPorDefecto(9))
    expect(r.finalParTotal).toBe(36)
    expect(r.holeDataMap[5]).toEqual({ numero: 5, par: 4, stroke_index: 5, yardaje: null })
    expect(sb.llamadas).toHaveLength(0)
  })

  // Revisión Fable #602: cancha escrita a mano, 9 hoyos en la vuelta → los defaults son 10-18.
  it('sin cancha y 9 hoyos desde el 10: defaults sobre los hoyos 10-18', async () => {
    const r = await cargarHoyosDelScorer(fakeSupabase({}) as never, { ...SIN_MATCH, course_id: null, recorridos: null, holes: 9, tees: 'azul', hoyo_inicio: 10 })
    expect(Object.keys(r.holeDataMap).map(Number)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
    expect(r.parMap[18]).toBe(4)
    expect(r.parMap[1]).toBeUndefined()
    expect(r.finalParTotal).toBe(36)
  })

  it('cancha sin course_holes: defaults', async () => {
    const sb = fakeSupabase({ course_holes: { data: [] } })
    const r = await cargarHoyosDelScorer(sb as never, { ...SIN_MATCH, course_id: 'c1', recorridos: null, holes: 18, tees: 'azul' })
    expect(r.finalParTotal).toBe(72)
    expect(Object.keys(r.parMap)).toHaveLength(18)
  })

  it('cancha de 9 jugada a 18: los hoyos 10-18 son los 1-9 otra vez, con yardaje del tee de la ronda', async () => {
    const sb = fakeSupabase({ course_holes: { data: CATALOGO_9 } })
    const r = await cargarHoyosDelScorer(sb as never, { ...SIN_MATCH, course_id: 'c1', recorridos: null, holes: 18, tees: 'blanco' })
    expect(Object.keys(r.parMap)).toHaveLength(18)
    expect(r.finalParTotal).toBe(72)
    expect(r.parMap[3]).toBe(3)
    expect(r.parMap[12]).toBe(3) // segunda vuelta del hoyo 3
    expect(r.holeDataMap[12].yardaje).toBe(362) // yardaje_blanco del hoyo 3 (origen)
    expect(r.holeDataMap[12].yardajes).toEqual({ negras: 402, azul: 382, blanco: 362, rojo: 302 })
    // SI de la segunda vuelta: pares (regla de dos vueltas)
    expect(r.holeDataMap[1].stroke_index).toBe(1)
    expect(r.holeDataMap[10].stroke_index).toBe(2)
  })

  it('yardajes sin verificar no se exponen', async () => {
    const sinVerificar = CATALOGO_9.map(h => ({ ...h, yardaje_verificado_at: null }))
    const sb = fakeSupabase({ course_holes: { data: sinVerificar } })
    const r = await cargarHoyosDelScorer(sb as never, { ...SIN_MATCH, course_id: 'c1', recorridos: null, holes: 9, tees: 'azul' })
    expect(r.holeDataMap[1].yardaje).toBeNull()
    expect(r.holeDataMap[1].yardajes).toBeUndefined()
  })
})

describe('resolverHandicapsDelScorer', () => {
  const ronda = { ...SIN_MATCH, course_id: 'c1', recorridos: null, holes: 18, tees: 'azul' }
  // #511 — sin sesión no se leen perfiles: el jugador con cuenta sin handicap en la
  // tarjeta sale en sinIndice (su 0 de scoring no se muestra ni se usa como neto).
  it('sin lector (scorer sin sesión): no consulta profiles y el jugador con cuenta queda en sinIndice', async () => {
    const sb = fakeSupabase({ profiles: { data: [{ id: 'u2', indice: 14.6 }] } })
    const r = await resolverHandicapsDelScorer(sb as never, {
      ...ronda,
      ronda_libre_jugadores: [
        { id: 'a', nombre: 'A', user_id: 'u1', handicap_de_inscripcion: false, scores: {}, handicap: 11.1, tees: null },
        { id: 'b', nombre: 'B', user_id: 'u2', handicap_de_inscripcion: false, scores: {}, handicap: null, tees: null },
      ],
    }, 72, null)
    expect(sb.llamadas.map(l => l.tabla)).not.toContain('profiles')
    expect([...r.sinIndice]).toEqual(['b'])
    expect(r.hcpMap.a).toBe(11)
  })
  // #1037: en la tarjeta de una copa el scorer sin sesión puntúa al inscrito con el índice de su inscripción (está en la
  // fila), el mismo neto que la vista pública. En stroke play el inscrito con cuenta sigue en sinIndice.
  it('sin sesión: el inscrito con cuenta puntúa con el índice de la inscripción y su HCP se pinta, en la copa y en stroke play', async () => {
    const inscritos = [
      { id: 'a', nombre: 'A', user_id: 'u1', handicap_de_inscripcion: true, scores: {}, handicap: 11.1, tees: null },
      { id: 'b', nombre: 'B', user_id: null, handicap_de_inscripcion: true, scores: {}, handicap: 4.2, tees: null },
    ]
    const copa = await resolverHandicapsDelScorer(fakeSupabase({}) as never, { ...ronda, modo_juego: 'neto', formato_juego: 'match_play', ronda_libre_jugadores: inscritos } as never, 72, null)
    expect([...copa.sinIndice]).toEqual([])
    expect(copa.hcpMap.a).toBe(11)
    // 28-dic: el espectador sin cuenta ve el HCP de todos (antes, Fable #1037 v2, el del inscrito no se pintaba).
    expect(copa.hcpAMostrar('a')).not.toBeNull()
    expect(copa.hcpAMostrar('b')).not.toBeNull()
    const medal = await resolverHandicapsDelScorer(fakeSupabase({}) as never, { ...ronda, modo_juego: 'neto', formato_juego: 'stroke_play', ronda_libre_jugadores: inscritos } as never, 72, null)
    expect([...medal.sinIndice]).toEqual([])
    expect(medal.hcpMap.a).toBe(11)
    expect(medal.hcpAMostrar('a')).not.toBeNull()
  })
  it.each([2, -2])('cancha donde el índice 0 da HCP %i: en neto individual el sin índice va con 0; el match iniciado no cambia', async fantasma => {
    const { resolverCourseData } = await import('@/golf/core/course-handicap')
    const mock = vi.mocked(resolverCourseData)
    const original = mock.getMockImplementation()!
    // Slope neutro: el hándicap de cancha es el índice más (rating − par).
    mock.mockImplementation((async () => ({ slope: 113, courseRating: 72 + fantasma, par: 72, is9Hole: false })) as never)
    try {
      const ronda_libre_jugadores = [
        { id: 'a', nombre: 'A', user_id: null, handicap_de_inscripcion: false, scores: {}, handicap: 9, tees: null },
        { id: 'b', nombre: 'B', user_id: null, handicap_de_inscripcion: false, scores: {}, handicap: null, tees: null },
        { id: 'c', nombre: 'C', user_id: null, handicap_de_inscripcion: false, scores: {}, handicap: 0, tees: null },
      ]
      const hcp = async (formato_juego: string) =>
        (await resolverHandicapsDelScorer(fakeSupabase({}) as never, { ...ronda, formato_juego, ronda_libre_jugadores } as never, 72, null)).hcpMap
      for (const formato of ['stroke_play', 'stableford']) {
        expect(await hcp(formato)).toEqual({ a: 9 + fantasma, b: 0, c: fantasma })
      }
      expect(await hcp('match_play')).toEqual({ a: 9 + fantasma, b: fantasma, c: fantasma })
    } finally { mock.mockImplementation(original) }
  })
  it('índice de la ronda > perfil > 0 para invitado; tee por jugador en minúsculas', async () => {
    // Fuente única courseHandicapsDeRonda: UNA consulta de perfiles para todos (batch).
    const sb = fakeSupabase({ profiles: { data: [{ id: 'u2', indice: 14.6 }] } })
    const { hcpMap, displayMap } = await resolverHandicapsDelScorer(sb as never, {
      ...ronda,
      ronda_libre_jugadores: [
        { id: 'a', nombre: 'A', user_id: 'u1', handicap_de_inscripcion: false, scores: {}, handicap: 11.1, tees: 'Blanco' },
        { id: 'b', nombre: 'B', user_id: 'u2', handicap_de_inscripcion: false, scores: {}, handicap: null, tees: null },
        { id: 'c', nombre: 'C', user_id: null, handicap_de_inscripcion: false, scores: {}, handicap: null, tees: null },
      ],
    }, 72, leerIndicesDelCliente(sb as never))
    expect(hcpMap).toEqual({ a: 11, b: 15, c: 0 })
    // C no tiene índice: no hay HCP que mostrar.
    expect(displayMap).toEqual({ a: 111, b: 115 })
    // Sólo B consulta el perfil (A trae índice, C es invitado).
    expect(sb.llamadas.filter(l => l.tabla === 'profiles')).toHaveLength(1)
    const { resolverCourseData } = await import('@/golf/core/course-handicap')
    const tees = (resolverCourseData as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(c => c[2])
    expect(new Set(tees)).toEqual(new Set(['blanco', 'azul']))
  })

  // Fable #1031 P1-B: el scorer de una copa de 9 no se queda sin abrir si no puede leer el torneo de la tarjeta: sigue
  // con la escala de 18 y lo avisa (`escalaDelHcpLeida: false`) para releerla; con la lectura bien, la de 9.
  it('copa de 9: escala leída → 9 y escalaDelHcpLeida; lectura caída → 18, escalaDelHcpLeida false y se reporta', async () => {
    const { resolverHandicapDisplayDeRonda } = await import('@/golf/core/course-handicap')
    const escalaPedida = () => vi.mocked(resolverHandicapDisplayDeRonda).mock.calls.map(c => c[2].hoyosDelHcpVisible)
    const nueve = { ...ronda, id: 'r1', holes: 9, ronda_libre_jugadores: [
      { id: 'a', nombre: 'A', user_id: null, handicap_de_inscripcion: false, scores: {}, handicap: 12.7, tees: null },
    ] }
    const RYDER = { hole_count: 9, formato_juego: 'match_play', format: 'match_play', hoyo_inicio: 1 }

    vi.mocked(resolverHandicapDisplayDeRonda).mockClear()
    const bien = await resolverHandicapsDelScorer(fakeSupabase({ tournament_groups: { data: [{ ronda_libre_id: 'r1', tournaments: RYDER }] } }) as never, nueve as never, 36, null)
    expect(bien.escalaDelHcpLeida).toBe(true)
    expect(escalaPedida()).toEqual([9])

    vi.mocked(resolverHandicapDisplayDeRonda).mockClear()
    captureError.mockClear()
    const caida = await resolverHandicapsDelScorer(fakeSupabase({ tournament_groups: { data: null, error: { code: '57014', message: 'timeout' } } }) as never, nueve as never, 36, null)
    expect(caida.escalaDelHcpLeida).toBe(false)
    expect(caida.escalaReintentable).toBe(true) // timeout de la base: releer puede funcionar
    expect(escalaPedida()).toEqual([18])
    expect(caida.hcpMap).toEqual(bien.hcpMap) // lo que puntúa no depende de la escala visible
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'data.resolverHandicapsDelScorer.escala' }))
    expect(bien.escalaReintentable).toBe(false)

    // Falla permanente (permisos): releer repite el error, así que el scorer no reintenta.
    const permanente = await resolverHandicapsDelScorer(fakeSupabase({ tournament_groups: { data: null, error: { code: '42501', message: 'permission denied' } } }) as never, nueve as never, 36, null)
    expect(permanente.escalaDelHcpLeida).toBe(false)
    expect(permanente.escalaReintentable).toBe(false)
  })

  // Fable #1031 vuelta 2, P2-1: la relectura de la escala tiene espera creciente y tope (antes era cada 4 s sin fin).
  it('esperaParaReleerLaEscala: 15, 30 y 60 s, cinco intentos y para', () => {
    expect([0, 1, 2, 3, 4, 5].map(esperaParaReleerLaEscala)).toEqual([15_000, 30_000, 60_000, 60_000, 60_000, null])
  })
})

describe('fetchEquiposDelScorer', () => {
  const jugadores = [
    { id: 'p1', nombre: 'Ana', user_id: null, handicap_de_inscripcion: false, scores: {} },
    { id: 'p2', nombre: 'Beto', user_id: null, handicap_de_inscripcion: false, scores: {} },
  ]
  it('formato individual: [] sin consultar', async () => {
    const sb = fakeSupabase({})
    expect(await fetchEquiposDelScorer(sb as never, { id: 'r1', formato_juego: 'stroke_play', ronda_libre_jugadores: jugadores })).toEqual([])
    expect(sb.llamadas).toHaveLength(0)
  })
  it('scramble: equipos por la fuente única con los nombres de los miembros en orden', async () => {
    const sb = fakeSupabase({
      ronda_equipos: { data: [{ id: 'e1', ronda_id: 'r1', nombre: 'Cóndores', handicap_equipo: 8, handicap_equipo_juego: 4, scores: { '1': 4 }, ronda_equipo_jugadores: [{ jugador_id: 'p2', orden: 2 }, { jugador_id: 'p1', orden: 1 }, { jugador_id: 'zz', orden: 3 }] }] },
    })
    const eq = await fetchEquiposDelScorer(sb as never, { id: 'r1', formato_juego: 'scramble', ronda_libre_jugadores: jugadores })
    expect(eq).toEqual([{ id: 'e1', nombre: 'Cóndores', handicap_equipo: 8, handicap_equipo_juego: 4, handicap_origen: 'calculado', scores: { '1': 4 }, jugadorIds: ['p1', 'p2', 'zz'], jugadorNombres: ['Ana', 'Beto', '?'], anotador_user_id: null, anotador_nombre: null, terminado_at: null }])
  })
  it('error de lectura: lanza, para que la carga termine en sin_conexion (con [] el scorer creía que no hay equipos)', async () => {
    const sb = fakeSupabase({ ronda_equipos: { error: { code: '', message: 'Failed to fetch' } } })
    await expect(fetchEquiposDelScorer(sb as never, { id: 'r1', formato_juego: 'scramble', ronda_libre_jugadores: jugadores })).rejects.toBeTruthy()
  })
  it('equipo anterior a handicap_equipo_juego (fila sin el dato): null, el motor parte el completo', async () => {
    const sb = fakeSupabase({
      ronda_equipos: { data: [{ id: 'e1', ronda_id: 'r1', nombre: 'Cóndores', handicap_equipo: 8, scores: {}, ronda_equipo_jugadores: [] }] },
    })
    const [eq] = await fetchEquiposDelScorer(sb as never, { id: 'r1', formato_juego: 'scramble', ronda_libre_jugadores: jugadores })
    expect(eq).toMatchObject({ handicap_equipo: 8, handicap_equipo_juego: null })
  })
})

describe('tarjetasDesdeLaRonda', () => {
  it('claves JSONB string → número, por jugador', () => {
    expect(tarjetasDesdeLaRonda({ ronda_libre_jugadores: [
      { id: 'p1', nombre: 'A', user_id: null, handicap_de_inscripcion: false, scores: { '10': 4, '11': 5 } },
      { id: 'p2', nombre: 'B', user_id: null, handicap_de_inscripcion: false, scores: null as never },
    ] })).toEqual({ p1: { 10: 4, 11: 5 }, p2: {} })
  })
})

describe('fetchRondaLibreParaScorer — orden de los jugadores', () => {
  // Prod 22-oct (ronda T2R1V3): el scorer de grupo reordenaba las filas al recargar.
  it('devuelve los jugadores en orden estable (creador primero), no en el orden físico de Postgres', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: {
      id: 'r1', codigo: 'ABC', creador_id: 'u-c',
      ronda_libre_jugadores: [
        { id: 'a', nombre: 'Inv Uno', user_id: null, handicap_de_inscripcion: false },
        { id: 'b', nombre: 'Inv Tres', user_id: null, handicap_de_inscripcion: false },
        { id: 'c', nombre: 'E2E Test', user_id: 'u-c', handicap_de_inscripcion: false },
      ],
    } } })
    const r = await fetchRondaLibreParaScorer(sb as never, 'ABC')
    expect(r.estado === 'ok' && r.ronda.ronda_libre_jugadores.map(j => j.nombre)).toEqual(['E2E Test', 'Inv Tres', 'Inv Uno'])
  })
})

// Revisión Fable (17-nov): `reglas_juego` en el SELECT compartido dejaba al scorer individual sin sesión (#511) en
// "sin conexión" para siempre: anon tiene grant por columnas y una columna fuera del grant hace fallar la lectura.
describe('COLUMNAS_RONDA_SCORER — legibles sin sesión', () => {
  const columnas = (select: string) => {
    const m = /^(.*?),\s*ronda_libre_jugadores\(([^)]*)\)(.*)$/.exec(select)!
    const lista = (x: string) => x.split(',').map(c => c.trim()).filter(Boolean)
    return { ronda: [...lista(m[1]), ...lista(m[3])], jugadores: lista(m[2]) }
  }
  it('todas las columnas del SELECT por defecto están en el grant de anon', () => {
    const { ronda, jugadores } = columnas(COLUMNAS_RONDA_SCORER)
    expect(ronda.filter(c => !ANON_COLUMN_SELECT.rondas_libres.includes(c))).toEqual([])
    expect(jugadores.filter(c => !ANON_COLUMN_SELECT.ronda_libre_jugadores.includes(c))).toEqual([])
  })
  it('reglas_juego solo con conReglasDelJuego (scorer de grupo, con sesión)', async () => {
    expect(ANON_COLUMN_SELECT.rondas_libres).not.toContain('reglas_juego')
    expect(columnas(COLUMNAS_RONDA_SCORER_CON_REGLAS).ronda).toContain('reglas_juego')
    const sb = fakeSupabase({ rondas_libres: { data: { id: 'r1', codigo: 'ABC', ronda_libre_jugadores: [] } } })
    await fetchRondaLibreParaScorer(sb as never, 'ABC', { conReglasDelJuego: true })
    expect(sb.llamadas[0].cadena[0]).toEqual(['select', [`${COLUMNAS_RONDA_SCORER_CON_REGLAS}, stableford_points`]])
  })
})

// Revisión Fable (2ª vuelta): la regresión más probable del P0 es que el scorer individual (que lee sin sesión)
// pida las reglas. Ese archivo no debe pasar `conReglasDelJuego`.
describe('scorer individual — nunca pide reglas_juego', () => {
  it('useRondaScoreData no usa conReglasDelJuego ni COLUMNAS_RONDA_SCORER_CON_REGLAS', () => {
    const fuente = readFileSync(path.resolve(process.cwd(), 'src/app/ronda-libre/[codigo]/score/hooks/useRondaScoreData.ts'), 'utf8')
    expect(fuente).toContain('fetchRondaLibreParaScorer(')
    expect(fuente).not.toMatch(/conReglasDelJuego|COLUMNAS_RONDA_SCORER_CON_REGLAS/)
  })
})

// Revisión Fable PR2 (b): la base sin la migración del anotador no puede dejar al scorer de grupo sin cargar.
describe('fetchRondaLibreParaScorer — base sin la migración del anotador', () => {
  const pideAnotador = (cadena: Cadena) => String(cadena.find(([op]) => op === 'select')?.[1][0]).includes('anotador_turno')
  for (const code of ['42703', 'PGRST204', 'PGRST200']) {
    it(`${code}: relee sin esas columnas, carga y lo reporta`, async () => {
      captureError.mockClear()
      const sb = fakeSupabase({
        rondas_libres: cadena => pideAnotador(cadena)
          ? { data: null, error: { code, message: 'column rondas_libres.anotador_turno does not exist' } }
          : { data: { id: 'r1', codigo: 'ABC', ronda_libre_jugadores: [] } },
      })
      const r = await fetchRondaLibreParaScorer(sb as never, 'ABC', { conReglasDelJuego: true })
      expect(r.estado).toBe('ok')
      // Con el sello (falla), sin el sello (falla: sigue pidiendo el anotador) y sin el anotador.
      expect(sb.llamadas).toHaveLength(3)
      expect(sb.llamadas[1].cadena[0]).toEqual(['select', [`${COLUMNAS_RONDA_SCORER_SIN_SELLO}, stableford_points`]])
      expect(sb.llamadas[2].cadena[0]).toEqual(['select', [`${COLUMNAS_RONDA_SCORER_SIN_ANOTADOR}, stableford_points`]])
      expect(captureError).toHaveBeenCalledTimes(1)
      expect(captureError.mock.calls[0][1]).toMatchObject({ level: 'warning' })
    })
  }

  it('las columnas de respaldo son las de siempre menos las del anotador', () => {
    expect(COLUMNAS_RONDA_SCORER_SIN_ANOTADOR).not.toContain('anotador_turno')
    expect(COLUMNAS_RONDA_SCORER_SIN_ANOTADOR).not.toContain('tournament_groups')
    expect(COLUMNAS_RONDA_SCORER_SIN_ANOTADOR).toContain('reglas_juego')
    expect(`${COLUMNAS_RONDA_SCORER_SIN_ANOTADOR}, ${COLUMNAS_DEL_ANOTADOR}`).toBe(COLUMNAS_RONDA_SCORER_SIN_SELLO)
    expect(`${COLUMNAS_RONDA_SCORER_SIN_SELLO}, tardios_usados_at`).toBe(COLUMNAS_RONDA_SCORER_CON_REGLAS)
    expect(COLUMNAS_RONDA_SCORER_SIN_SELLO).toContain('anotador_turno')
  })

  // Migración del anotador aplicada pero no la del sello (20261207100000): el anotador NO se apaga.
  it('base sin el sello de tardíos: relee sin él, conserva el anotador y lo reporta', async () => {
    captureError.mockClear()
    const pideSello = (cadena: Cadena) => String(cadena.find(([op]) => op === 'select')?.[1][0]).includes('tardios_usados_at')
    const sb = fakeSupabase({
      rondas_libres: cadena => pideSello(cadena)
        ? { data: null, error: { code: '42703', message: 'column rondas_libres.tardios_usados_at does not exist' } }
        : { data: { id: 'r1', codigo: 'ABC', anotador_turno: 2, ronda_libre_jugadores: [] } },
    })
    const r = await fetchRondaLibreParaScorer(sb as never, 'ABC', { conReglasDelJuego: true })
    expect(r.estado).toBe('ok')
    expect(sb.llamadas).toHaveLength(2)
    expect(sb.llamadas[1].cadena[0]).toEqual(['select', [`${COLUMNAS_RONDA_SCORER_SIN_SELLO}, stableford_points`]])
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(String(captureError.mock.calls[0][0])).toContain('sello')
  })

  it('otro error (5xx, permiso) no relee: sin conexión como siempre', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: null, error: { code: '42501' } } })
    const r = await fetchRondaLibreParaScorer(sb as never, 'ABC', { conReglasDelJuego: true })
    expect(r.estado).toBe('sin_conexion')
    expect(sb.llamadas).toHaveLength(1)
  })
})
