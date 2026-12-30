import { describe, it, expect, vi, beforeEach } from 'vitest'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import {
  fetchEstadoRondaLibre,
  fetchRondaParaCierre,
  fetchRatingsDelTee,
  guardarTarjetaEnHistorial,
  fetchIndicesDeUsuario,
  recalcularIndiceGolfers,
  actualizarNivelDelJugador,
  fetchNombreDeEquipoDelJugador,
  PG_INSUFFICIENT_PRIVILEGE,
  PLAZO_GUARDAR_TARJETA_MS,
  type RatingsPorTee,
} from './ronda-libre-finalizar'
import { actualizarScoresDeRonda } from './historial-edicion'
import { grossAjustadoDeFila } from './ajuste-whs-fila'
import { teesComoLosDevuelveLaBase } from '@/test/tees-por-prefijo'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

type Cadena = Array<[string, unknown[]]>
type Respuesta = { data?: unknown; error?: unknown; count?: number | null }

/**
 * Cliente falso: `from(tabla)` devuelve un builder encadenable que al hacer
 * `await` resuelve lo que diga `porTabla[tabla]` (valor fijo o función de la
 * cadena de llamadas). Registra cada cadena para poder afirmar sobre ella.
 */
function fakeSupabase(
  porTabla: Record<string, Respuesta | ((cadena: Cadena) => Respuesta)>,
  rpc: (fn: string, args: unknown) => Respuesta = () => ({ data: true, error: null }),
) {
  const llamadas: Array<{ tabla: string; cadena: Cadena }> = []
  const resolverTabla = (tabla: string, cadena: Cadena) => {
    const r = porTabla[tabla]
    const base = typeof r === 'function' ? r(cadena) : (r ?? {})
    const res = { data: null, error: null, ...base } as Respuesta & { data: unknown }
    // La búsqueda del tee por nombre recibe una lista con nombres, como de la base (`teesComoLosDevuelveLaBase`).
    const ilike = cadena.find(([m]) => m === 'ilike')
    if (tabla === 'course_tees' && ilike && !res.error) res.data = teesComoLosDevuelveLaBase(res.data, ilike[1][1] as string)
    return res
  }
  // El guardado del historial va por RPC (`guardar_tarjeta_ronda_libre`): se registra como una llamada a
  // `historical_rounds` con la cadena [['guardar', [fila]]] y contesta lo que diga `porTabla.historical_rounds`.
  const rpcSpy = vi.fn(async (fn: string, args: unknown) => {
    if (fn === 'guardar_tarjeta_ronda_libre') {
      const cadena: Cadena = [['guardar', [(args as { p_fila: unknown }).p_fila]]]
      llamadas.push({ tabla: 'historical_rounds', cadena })
      return resolverTabla('historical_rounds', cadena)
    }
    return { data: null, error: null, ...rpc(fn, args) }
  })
  return {
    llamadas,
    rpc: rpcSpy,
    from(tabla: string) {
      const cadena: Cadena = []
      llamadas.push({ tabla, cadena })
      const resolver = () => resolverTabla(tabla, cadena)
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

/** El guardado en `historical_rounds` por RPC (antes va la lectura del índice del día). */
const insercion = (sb: ReturnType<typeof fakeSupabase>) =>
  sb.llamadas.find(l => l.tabla === 'historical_rounds' && l.cadena[0]?.[0] === 'guardar')!

const PAR: Record<number, number> = { 1: 4, 2: 4, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4, 9: 5, 10: 4, 11: 3, 12: 4, 13: 4, 14: 3, 15: 4, 16: 4, 17: 5, 18: 5 }
const TEE = { rating: 71.3, slope: 128, front_course_rating: 35.6, front_slope_rating: 126, back_course_rating: 35.7, back_slope_rating: 130 }

const ronda = {
  course_name: 'Los Leones', course_id: 'c1', fecha: '2026-09-30', formato_juego: 'stroke_play' as const, modo_juego: 'gross' as const,
  holes: 18, hoyo_inicio: 1, tees: 'azul',
  id: 'r1', codigo: 'ABC', estado: 'en_curso', ronda_libre_jugadores: [],
}
const scores18: Record<number, number> = {}
for (let h = 1; h <= 18; h++) scores18[h] = PAR[h] + 1

beforeEach(() => captureError.mockClear())

describe('fetchEstadoRondaLibre / fetchRondaParaCierre', () => {
  it('estado de la ronda por código', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: { estado: 'finalizada' } } })
    expect(await fetchEstadoRondaLibre(sb as never, 'ABC')).toBe('finalizada')
    expect(sb.llamadas[0].cadena).toEqual([['select', ['estado']], ['eq', ['codigo', 'ABC']], ['single', []]])
  })
  it('ronda borrada (PGRST116): RONDA_NO_EXISTE, no una falla de red', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: null, error: { code: 'PGRST116' } } })
    expect(await fetchEstadoRondaLibre(sb as never, 'ABC')).toBe('no_existe')
  })
  it('null cuando la lectura no trae datos (red)', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: null } })
    expect(await fetchEstadoRondaLibre(sb as never, 'ABC')).toBeNull()
    expect(await fetchRondaParaCierre(sb as never, 'ABC')).toBeNull()
  })
  it('ronda fresca con las tarjetas de todos', async () => {
    const sb = fakeSupabase({ rondas_libres: { data: { estado: 'en_curso', ronda_libre_jugadores: [{ id: 'p1', scores: { '1': 4 } }] } } })
    expect(await fetchRondaParaCierre(sb as never, 'ABC')).toEqual({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { '1': 4 } }] })
  })
})

describe('fetchRatingsDelTee', () => {
  it('sin cancha no consulta nada', async () => {
    const sb = fakeSupabase({})
    expect(await fetchRatingsDelTee(sb as never, null, 'azul', hoyosDeLaRonda(1, 18))).toEqual({ slope: null, cr: null, nineHole: null })
    expect(sb.llamadas).toHaveLength(0)
  })

  it('tee publicado: CR/slope del tee y, en una vuelta de 9 desde el 10, los ratings del BACK', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE } })
    const r = await fetchRatingsDelTee(sb as never, 'c1', 'azul', hoyosDeLaRonda(10, 9))
    expect(r).toEqual({ slope: 128, cr: 71.3, nineHole: { cr9h: 35.7, slope9h: 130 } })
    expect(sb.llamadas.map(l => l.tabla)).toEqual(['course_tees'])
    expect(sb.llamadas[0].cadena).toContainEqual(['ilike', ['nombre', 'azul%']])
  })

  it('18 hoyos: sin rating de 9 (no es una mitad)', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE } })
    const r = await fetchRatingsDelTee(sb as never, 'c1', 'azul', hoyosDeLaRonda(1, 18))
    expect(r.nineHole).toBeNull()
  })

  it('tee sin rating → cae al rating de la cancha', async () => {
    const sb = fakeSupabase({ course_tees: { data: null }, courses: { data: { slope_rating: 120, course_rating: 70.1 } } })
    const r = await fetchRatingsDelTee(sb as never, 'c1', 'blanco', hoyosDeLaRonda(1, 18))
    expect(r).toEqual({ slope: 120, cr: 70.1, nineHole: null })
    expect(sb.llamadas.map(l => l.tabla)).toEqual(['course_tees', 'courses'])
  })

  it('sin tee no consulta course_tees, sólo la cancha', async () => {
    const sb = fakeSupabase({ courses: { data: { slope_rating: 120, course_rating: 70.1 } } })
    const r = await fetchRatingsDelTee(sb as never, 'c1', '', hoyosDeLaRonda(1, 18))
    expect(r.slope).toBe(120)
    expect(sb.llamadas.map(l => l.tabla)).toEqual(['courses'])
  })
})

describe('guardarTarjetaEnHistorial', () => {
  const base = () => ({
    ronda, jugador: { id: 'p1', tees: null }, userId: 'u1', scores: scores18, scoresPorJugador: {},
    hoyos: hoyosDeLaRonda(1, 18), parMap: PAR, ratingsPorTee: new Map() as RatingsPorTee,
  })

  it('si la base no responde vence el plazo y vuelve como error, con la tarjeta para mostrar', async () => {
    vi.useFakeTimers()
    try {
      const colgado: Record<string, unknown> = new Proxy({}, { get: (_t, p) => (p === 'then' ? () => {} : () => colgado) })
      const sb = { from: () => colgado, rpc: () => colgado }
      const pendiente = guardarTarjetaEnHistorial(sb as never, base())
      await vi.advanceTimersByTimeAsync(PLAZO_GUARDAR_TARJETA_MS + 1)
      const r = await pendiente
      expect(r.status).toBe('error')
      expect(r.tarjeta.totalGross).toBeGreaterThan(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['el tee', { course_tees: { error: { message: 'Failed to fetch', code: '' } } }],
    ['la cancha', { course_tees: { data: null }, courses: { error: { message: 'canceling statement due to statement timeout', code: '57014' } } }],
  ])('si falla la lectura del rating (%s) vuelve como error reintentable y no inserta nada', async (_q, tablas) => {
    const sb = fakeSupabase(tablas)
    const r = await guardarTarjetaEnHistorial(sb as never, base())
    expect(r.status).toBe('error')
    expect(r.tarjeta.totalGross).toBeGreaterThan(0)
    expect(sb.llamadas.some(l => l.tabla === 'historical_rounds' && l.cadena[0]?.[0] === 'guardar')).toBe(false)
  })

  it('sin hoyos jugados no inserta', async () => {
    const sb = fakeSupabase({})
    const r = await guardarTarjetaEnHistorial(sb as never, { ...base(), scores: {} })
    expect(r.status).toBe('sin_hoyos')
    expect(sb.llamadas.some(l => l.tabla === 'historical_rounds')).toBe(false)
  })

  it('guarda la fila canónica con ratings y diferencial, y devuelve el id', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: c => (c[0][0] === 'guardar' ? { data: 'h1' } : {}) })
    const r = await guardarTarjetaEnHistorial(sb as never, base())
    expect(r.status).toBe('insertada')
    if (r.status !== 'insertada') return
    expect(r.id).toBe('h1')
    const ins = insercion(sb)
    const [metodo, [fila]] = ins.cadena[0] as [string, [Record<string, unknown>]]
    expect(metodo).toBe('guardar')
    expect(fila).toMatchObject({
      user_id: 'u1', course_name: 'Los Leones', course_id: 'c1', total_gross: 90, holes_played: 18,
      tee_color: 'azul', slope_rating: 128, course_rating: 71.3,
      metadata: { hoyos: hoyosDeLaRonda(1, 18), ronda_libre_jugador_id: 'p1' },
      formato_juego: 'stroke_play', modo_juego: 'gross', privacy: 'private',
    })
    // (90 − 71.3) × 113 / 128
    expect(fila.diferencial).toBeCloseTo(16.51, 2)
    expect(ins.cadena.map(c => c[0])).toEqual(['guardar'])
  })

  describe('#1055: la tarjeta se mide con la ficha del género de quien la juega', () => {
    // Las Brisas Sur-Norte: el creador eligió «Damas» para el grupo mixto. El rojo de cada carta con ratings distintos y
    // el hoyo 2 par 5 en la DAMAS y par 4 en la VARONES, para que la fila delate de qué ficha salió cada cosa.
    const fichas = [
      { id: 'c-d', nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (DAMAS)', par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 7, activa: true, canonical_course_id: null },
      { id: 'c-v', nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (VARONES)', par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 7, activa: true, canonical_course_id: null },
    ]
    const rojo: Record<string, typeof TEE> = { 'c-d': { ...TEE, rating: 74.9, slope: 134 }, 'c-v': { ...TEE, rating: 70.1, slope: 124 } }
    const PAR_V: Record<number, number> = { ...PAR, 2: 4 }
    const PAR_D: Record<number, number> = { ...PAR, 2: 5 }
    const fichaDe = (c: Cadena) => c.find(([m, a]) => m === 'eq' && a[0] === 'course_id')?.[1][1] as string
    const hoyosDe = (par: Record<number, number>) => Object.entries(par).map(([n, p]) => ({ numero: Number(n), par: p, stroke_index: Number(n), recorrido: null }))
    const sbDe = (extra: Record<string, Respuesta | ((c: Cadena) => Respuesta)> = {}) => fakeSupabase({
      profiles: { data: { genero: 'M' } },
      courses: c => (c.some(([m]) => m === 'single') ? { data: null } : { data: fichas }),
      // Con `single` es la lectura por prefijo de la ficha de la ronda; sin él, la verificación del tee en la hermana.
      course_tees: c => (c.some(([m]) => m === 'single') ? { data: rojo[fichaDe(c)] } : { data: [{ nombre: 'rojo', ...rojo[fichaDe(c)] }] }),
      course_holes: c => ({ data: hoyosDe(fichaDe(c) === 'c-v' ? PAR_V : PAR_D) }),
      historical_rounds: c => (c[0][0] === 'guardar' ? { data: 'h1' } : {}),
      ...extra,
    })
    const rondaDamas = { ...ronda, course_id: 'c-d', tees: 'rojo' }

    it('un varón entra con la VARONES: course_id, ratings de su rojo exacto y par por hoyo de su carta', async () => {
      const sb = sbDe()
      const r = await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: rondaDamas, parMap: PAR_D })
      expect(r.status).toBe('insertada')
      const [, [fila]] = insercion(sb).cadena[0] as [string, [Record<string, unknown>]]
      expect(fila).toMatchObject({ course_id: 'c-v', course_name: 'Los Leones', tee_color: 'rojo', course_rating: 70.1, slope_rating: 124 })
      // P1-2: el par de la fila es el de la VARONES (hoyo 2 par 4), no el del scorer sobre la DAMAS (par 5).
      expect((fila.par_per_hole as Record<string, number>)['2']).toBe(4)
      // P2-3: el rating sale de la fila verificada, sin la lectura por prefijo.
      expect(sb.llamadas.some(l => l.tabla === 'course_tees' && l.cadena.some(([m]) => m === 'ilike'))).toBe(false)
      // (90 − 70.1) × 113 / 124
      expect(fila.diferencial).toBeCloseTo(18.13, 2)
    })

    it('con el nombre de la ronda con marcador de género, la fila lleva el de su ficha', async () => {
      const sb = sbDe()
      await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: { ...rondaDamas, course_name: fichas[0].nombre }, parMap: PAR_D })
      const [, [fila]] = insercion(sb).cadena[0] as [string, [Record<string, unknown>]]
      expect(fila.course_name).toBe(fichas[1].nombre)
    })

    it('P2-2: una tarjeta de grupo de torneo NO cambia de ficha (la resuelve el torneo, como el board)', async () => {
      const sb = sbDe({ tournament_groups: { data: [{ tournament_id: 't1', tournaments: { afecta_estadisticas: true } }] } })
      const r = await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: rondaDamas, parMap: PAR_D })
      expect(r.status).toBe('insertada')
      const [, [fila]] = insercion(sb).cadena[0] as [string, [Record<string, unknown>]]
      expect(fila).toMatchObject({ course_id: 'c-d', course_rating: 74.9, slope_rating: 134 })
      expect((fila.par_per_hole as Record<string, number>)['2']).toBe(5)
      expect(sb.llamadas.some(l => l.tabla === 'profiles' && l.cadena.some(([m, a]) => m === 'select' && String(a[0]).includes('genero')))).toBe(false)
    })
  })

  describe('#1236: una jugadora en un tee sin rating de damas no queda medida con el de varones', () => {
    const fichas = [
      { id: 'c-d', nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (DAMAS)', par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 7, activa: true, canonical_course_id: null },
      { id: 'c-v', nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (VARONES)', par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 7, activa: true, canonical_course_id: null },
    ]
    const BLANCO_M = { ...TEE, nombre: 'blanco', genero: 'M', rating: 70.1, slope: 127 }
    const fichaDe = (c: Cadena) => c.find(([m, a]) => m === 'eq' && a[0] === 'course_id')?.[1][1] as string
    // La carta DAMAS no tiene blanco; la VARONES sí, solo de varones.
    const sbDe = (genero: string | null, extra: Record<string, Respuesta | ((c: Cadena) => Respuesta)> = {}) => fakeSupabase({
      profiles: { data: { genero } },
      courses: c => (c.some(([m]) => m === 'single') ? { data: null } : { data: fichas }),
      course_tees: c => ({ data: fichaDe(c) === 'c-v' ? [BLANCO_M] : [] }),
      historical_rounds: c => (c[0][0] === 'guardar' ? { data: 'h1' } : {}),
      ...extra,
    })
    const rondaVarones = { ...ronda, course_id: 'c-v', tees: 'blanco' }
    const fila = (sb: ReturnType<typeof fakeSupabase>) => (insercion(sb).cadena[0] as [string, [Record<string, unknown>]])[1][0]

    it('se guarda la tarjeta, sin rating ni diferencial; un varón en el mismo tee, con el suyo (caché por género)', async () => {
      const cache: RatingsPorTee = new Map()
      const sbF = sbDe('F')
      const r = await guardarTarjetaEnHistorial(sbF as never, { ...base(), ronda: rondaVarones, ratingsPorTee: cache })
      expect(r.status).toBe('insertada')
      expect(fila(sbF)).toMatchObject({ course_id: 'c-v', course_rating: null, slope_rating: null, diferencial: null })
      const sbM = sbDe('M')
      await guardarTarjetaEnHistorial(sbM as never, { ...base(), jugador: { id: 'p2', tees: 'blanco' }, ronda: rondaVarones, ratingsPorTee: cache })
      expect(fila(sbM)).toMatchObject({ course_rating: 70.1, slope_rating: 127 })
      expect(fila(sbM).diferencial).not.toBeNull()
      expect([...cache.keys()].sort()).toEqual(['c-v|blanco|F', 'c-v|blanco|M'])
    })

    it('si el perfil no contesta y el tee es de un solo género, error reintentable (no se mide sin saber el género)', async () => {
      const sb = sbDe('F', { profiles: { error: { message: 'red', code: '08006' } } })
      const r = await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: rondaVarones })
      expect(r.status).toBe('error')
      expect(sb.llamadas.some(l => l.tabla === 'historical_rounds' && l.cadena[0]?.[0] === 'guardar')).toBe(false)
    })

    it('si el perfil no contesta pero el tee sirve a ambos géneros, se guarda con su rating', async () => {
      const sb = sbDe('F', { profiles: { error: { message: 'red', code: '08006' } }, course_tees: () => ({ data: [{ ...BLANCO_M, genero: null }] }) })
      const r = await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: rondaVarones })
      expect(r.status).toBe('insertada')
      expect(fila(sb)).toMatchObject({ course_rating: 70.1, slope_rating: 127 })
    })

    it.each([['F', 'error'], ['M', 'insertada']] as const)('el perfil falla en el plazo corto y la relectura contesta %s: %s', async (genero, status) => {
      let lecturas = 0
      const sb = sbDe(genero, { profiles: () => (++lecturas === 1 ? { error: { message: 'red', code: '08006' } } : { data: { genero } }) })
      const r = await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: rondaVarones })
      expect(r.status).toBe(status)
      if (status === 'insertada') expect(fila(sb)).toMatchObject({ course_rating: 70.1, slope_rating: 127 })
    })

    it('si no se pudo leer su carta, error reintentable (no «sin rating» ni el de varones)', async () => {
      const sb = sbDe('F', { course_holes: () => ({ error: { message: 'red', code: '08006' } }) , course_tees: c => ({ data: fichaDe(c) === 'c-v' ? [BLANCO_M] : [BLANCO_M] }) })
      const r = await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: rondaVarones })
      expect(r.status).toBe('error')
      expect(sb.llamadas.some(l => l.tabla === 'historical_rounds' && l.cadena[0]?.[0] === 'guardar')).toBe(false)
    })
  })

  it('#1055: sin género en el perfil queda la ficha que eligió el creador (no se adivina)', async () => {
    const sb = fakeSupabase({ profiles: { data: { genero: null } }, course_tees: { data: TEE }, historical_rounds: c => (c[0][0] === 'guardar' ? { data: 'h1' } : {}) })
    await guardarTarjetaEnHistorial(sb as never, base())
    const [, [fila]] = insercion(sb).cadena[0] as [string, [Record<string, unknown>]]
    expect(fila.course_id).toBe('c1')
    expect(sb.llamadas.some(l => l.tabla === 'courses' && l.cadena.some(([m, a]) => m === 'in' && a[0] === 'id'))).toBe(false)
  })

  it('Timba: la tarjeta del retirado no lleva los golpes anotados desde su retiro (el motor tampoco los cuenta)', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: c => (c[0][0] === 'guardar' ? { data: 'h1' } : {}) })
    const r = await guardarTarjetaEnHistorial(sb as never, { ...base(), retiradoDesde: 10 })
    expect(r.status).toBe('insertada')
    expect(r.tarjeta.holesPlayed).toBe(9)
    expect(r.tarjeta.scores.slice(9).every(g => g == null)).toBe(true)
  })

  it('va por el RPC que toma la ronda (no se cruza con «Descartar ronda», #868): nunca un INSERT directo', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: c => (c[0][0] === 'guardar' ? { data: 'h1' } : {}) })
    await guardarTarjetaEnHistorial(sb as never, base())
    expect(sb.rpc).toHaveBeenCalledWith('guardar_tarjeta_ronda_libre', { p_fila: expect.objectContaining({ user_id: 'u1' }) })
    expect(sb.llamadas.some(l => l.tabla === 'historical_rounds' && l.cadena.some(c => c[0] === 'insert'))).toBe(false)
  })

  describe('respaldo mientras la migración del RPC no está aplicada (PGRST202)', () => {
    /** RPC inexistente; el INSERT directo contesta `insert`. */
    const sinRpc = (insert: { data?: unknown; error?: unknown }) => fakeSupabase({
      course_tees: { data: TEE },
      historical_rounds: c => (c[0][0] === 'guardar'
        ? { error: { code: 'PGRST202', message: 'Could not find the function public.guardar_tarjeta_ronda_libre' } }
        : insert),
    })
    const insertDirecto = (sb: ReturnType<typeof fakeSupabase>) =>
      sb.llamadas.find(l => l.tabla === 'historical_rounds' && l.cadena.some(c => c[0] === 'insert'))

    it('guarda igual por el INSERT directo de antes, con la misma fila, y lo reporta con su tag', async () => {
      const sb = sinRpc({ data: { id: 'h9' } })
      const r = await guardarTarjetaEnHistorial(sb as never, base())
      expect(r).toMatchObject({ status: 'insertada', id: 'h9' })
      const fila = (sb.rpc.mock.calls[0][1] as { p_fila: unknown }).p_fila
      expect(insertDirecto(sb)?.cadena).toEqual([['insert', [fila]], ['select', ['id']], ['single', []]])
      expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'historial.respaldo_sin_rpc', level: 'warning' }))
    })
    it('23505 en el respaldo → duplicada; otro error → error', async () => {
      expect((await guardarTarjetaEnHistorial(sinRpc({ error: { code: '23505' } }) as never, base())).status).toBe('duplicada')
      const r = await guardarTarjetaEnHistorial(sinRpc({ error: { code: '42501' } }) as never, base())
      expect(r.status).toBe('error')
    })
    it('con el RPC presente nunca usa el respaldo', async () => {
      const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: { error: { code: '42501' } } })
      await guardarTarjetaEnHistorial(sb as never, base())
      expect(insertDirecto(sb)).toBeUndefined()
      expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'historial.respaldo_sin_rpc' }))
    })
    it('42883 con el RPC presente (falla una función que él llama): error, sin respaldo que se salte el lock', async () => {
      const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: c => (c[0][0] === 'guardar' ? { error: { code: '42883', message: 'function x() does not exist' } } : { data: { id: 'h9' } }) })
      const r = await guardarTarjetaEnHistorial(sb as never, base())
      expect(r.status).toBe('error')
      expect(insertDirecto(sb)).toBeUndefined()
      expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'historial.respaldo_sin_rpc' }))
    })
  })

  it('ronda descartada mientras se guardaba (P0001 del RPC) → error, nunca «insertada»', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: { error: { code: 'P0001', message: 'RONDA_NOT_FOUND' } } })
    const r = await guardarTarjetaEnHistorial(sb as never, base())
    expect(r.status).toBe('error')
  })

  it('23505 (ya guardada desde el otro scorer) → duplicada, la primera queda', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: { error: { code: '23505', message: 'dup' } } })
    const r = await guardarTarjetaEnHistorial(sb as never, base())
    expect(r.status).toBe('duplicada')
  })

  it('otro error de PostgREST → error con el error original', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: { error: { code: '42501', message: 'rls' } } })
    const r = await guardarTarjetaEnHistorial(sb as never, base())
    expect(r.status).toBe('error')
    if (r.status === 'error') expect((r.error as { code?: string }).code).toBe('42501')
  })

  it('scramble / foursome: diferencial null (el score es del equipo)', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: {} })
    await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: { ...ronda, formato_juego: 'scramble' as never } })
    const [, [fila]] = insercion(sb).cadena[0] as [string, [Record<string, unknown>]]
    expect(fila.diferencial).toBeNull()
    expect(fila.slope_rating).toBe(128) // los ratings sí se guardan
  })

  it('el cache de ratings por tee evita consultar dos veces el mismo tee', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: {} })
    const cache: RatingsPorTee = new Map()
    await guardarTarjetaEnHistorial(sb as never, { ...base(), ratingsPorTee: cache })
    await guardarTarjetaEnHistorial(sb as never, { ...base(), jugador: { id: 'p2', tees: 'AZUL' }, ratingsPorTee: cache })
    expect(sb.llamadas.filter(l => l.tabla === 'course_tees')).toHaveLength(1)
    // sin género en el perfil: la clave lleva el género vacío
    expect(cache.has('c1|azul|')).toBe(true)
  })

  it('menos de 9 hoyos: sin diferencial aunque haya ratings', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: {} })
    await guardarTarjetaEnHistorial(sb as never, { ...base(), scores: { 1: 4, 2: 4, 3: 3 } })
    const [, [fila]] = insercion(sb).cadena[0] as [string, [Record<string, unknown>]]
    expect(fila.holes_played).toBe(3)
    expect(fila.diferencial).toBeNull()
  })

  it('formato por equipos: el nombre del equipo viaja a la fila (lo resuelve el guardado, no el que llama)', async () => {
    const sb = fakeSupabase({
      course_tees: { data: TEE }, historical_rounds: {},
      ronda_equipo_jugadores: { data: { ronda_equipos: { nombre: 'Cóndores' } } },
    })
    await guardarTarjetaEnHistorial(sb as never, { ...base(), ronda: { ...ronda, formato_juego: 'best_ball' as never } })
    const [, [fila]] = insercion(sb).cadena[0] as [string, [Record<string, unknown>]]
    expect(fila).toMatchObject({ match_result: null, team_name: 'Cóndores' })
  })
})

describe('guardarTarjetaEnHistorial — Adjusted Gross Score WHS 3.1 (#545)', () => {
  // Catálogo de 18 hoyos con el par de PAR y SI = número de hoyo.
  const CATALOGO = Object.entries(PAR).map(([n, par]) => ({ numero: Number(n), par, stroke_index: Number(n), recorrido: null }))
  const CANCHA = { slope_rating: 128, course_rating: 71.3, par_total: 72 }
  const conJugador = (handicap: number | null, formato = 'stroke_play') => ({
    ...ronda, formato_juego: formato as never,
    ronda_libre_jugadores: [{ id: 'p1', nombre: 'Ana', handicap, user_id: 'u1', scores: {}, tees: null }],
  }) as never
  const base = (r: unknown, scores: Record<number, number>, parMap: Record<number, number> = PAR) => ({
    ronda: r as typeof ronda, jugador: { id: 'p1', tees: null }, userId: 'u1', scores, scoresPorJugador: {},
    hoyos: hoyosDeLaRonda(1, 18), parMap, ratingsPorTee: new Map() as RatingsPorTee,
  })
  const filaInsertada = (sb: ReturnType<typeof fakeSupabase>) =>
    (insercion(sb).cadena[0] as [string, [Record<string, unknown>]])[1][0]
  const ajusteDe = (fila: Record<string, unknown>) => (fila.metadata as { ajuste_whs: Record<string, unknown> }).ajuste_whs
  const conCatalogo = (indice: number | null, extra: Record<string, Respuesta | ((c: Cadena) => Respuesta)> = {}) => fakeSupabase({
    course_tees: { data: TEE }, courses: { data: CANCHA }, course_holes: { data: CATALOGO },
    profiles: { data: { indice } }, historical_rounds: {}, ...extra,
  })
  // Un 11 en el hoyo 4 (par 5, SI 4) y bogey en el resto.
  const conDesastre = { ...scores18, 4: 11 }
  const bruto = 90 - 6 + 11

  it('stroke play con índice: el 11 en el par 5 se topa en doble bogey neto y el diferencial sale del ajustado', async () => {
    const sb = conCatalogo(12)
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), conDesastre))
    const fila = filaInsertada(sb)
    // CH = round(12 × 128/113 + (71.3 − 72)) = 13 → golpe en SI 4 → tope 5 + 2 + 1 = 8.
    expect(fila.total_gross).toBe(bruto)
    expect(fila.adjusted_gross).toBe(bruto - 3)
    expect(fila.diferencial).toBeCloseTo(((bruto - 3) - 71.3) * 113 / 128, 2)
    expect(ajusteDe(fila)).toMatchObject({ course_hcp: 13, indice: 12, si_fuente: 'catalogo', hoyos_topados: [{ hoyo: 4, gross: 11, tope: 8 }], hoyos_sin_par: [] })
  })

  it('el índice declarado en la tarjeta de la ronda manda sobre el del perfil', async () => {
    const sb = conCatalogo(30)
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(12), conDesastre))
    expect(ajusteDe(filaInsertada(sb))).toMatchObject({ indice: 12, course_hcp: 13 })
  })

  // «HCP a mano» vale solo para esa ronda: la fila jugó con el índice del HCP escrito (12), pero el tope de SU
  // historial usa su índice propio y, si no tenía, el de su perfil del día.
  const filaConHcpAMano = (indicePropio: number | null) => (c: Cadena) =>
    JSON.stringify(c).includes('hcp_a_mano')
      ? { data: { handicap: 12, hcp_a_mano: 14, indice_propio: indicePropio } }
      : {}

  it('con HCP a mano, el tope usa el índice propio del jugador y no el del HCP escrito', async () => {
    const sb = conCatalogo(30, { ronda_libre_jugadores: filaConHcpAMano(20) })
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(12), conDesastre))
    expect(ajusteDe(filaInsertada(sb))).toMatchObject({ indice: 20 })
  })

  it('con HCP a mano y sin índice propio, el tope usa el de su perfil del día', async () => {
    const sb = conCatalogo(30, { ronda_libre_jugadores: filaConHcpAMano(null) })
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(12), conDesastre))
    expect(ajusteDe(filaInsertada(sb))).toMatchObject({ indice: 30 })
  })

  it('si leer la marca del HCP a mano lanza, el tope usa el índice de la fila y se reporta', async () => {
    captureError.mockClear()
    const sb = conCatalogo(30, {
      ronda_libre_jugadores: c => { if (JSON.stringify(c).includes('hcp_a_mano')) throw new Error('red caída'); return {} },
    })
    const r = await guardarTarjetaEnHistorial(sb as never, base(conJugador(12), conDesastre))
    expect(r.status).toBe('insertada')
    expect(ajusteDe(filaInsertada(sb))).toMatchObject({ indice: 12, course_hcp: 13, hoyos_topados: [{ hoyo: 4, gross: 11, tope: 8 }] })
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'ronda-libre.tope-whs.hcp-a-mano' }))
  })

  it('base sin las columnas del HCP a mano: el índice de la fila, como antes, y sin reportar', async () => {
    captureError.mockClear()
    const sb = conCatalogo(30, {
      ronda_libre_jugadores: c => (JSON.stringify(c).includes('hcp_a_mano')
        ? { error: { code: '42703', message: 'column ronda_libre_jugadores.hcp_a_mano does not exist' } }
        : {}),
    })
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(12), conDesastre))
    expect(ajusteDe(filaInsertada(sb))).toMatchObject({ indice: 12, course_hcp: 13 })
    expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'ronda-libre.tope-whs.hcp-a-mano' }))
  })

  it('sin índice (Regla 3.1a): tope par + 5', async () => {
    const sb = conCatalogo(null)
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), conDesastre))
    const fila = filaInsertada(sb)
    expect(fila.adjusted_gross).toBe(bruto - 1)
    expect(ajusteDe(fila)).toMatchObject({ course_hcp: null, indice: null, hoyos_topados: [{ hoyo: 4, gross: 11, tope: 10 }] })
  })

  it('sin Course Rating/Slope creíbles NO aproxima el CH con el índice: tope par + 5 (P1-b)', async () => {
    const sb = conCatalogo(12, { course_tees: { data: null }, courses: { data: null } })
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), conDesastre))
    const fila = filaInsertada(sb)
    expect(ajusteDe(fila)).toMatchObject({ course_hcp: null, indice: 12, hoyos_topados: [{ hoyo: 4, gross: 11, tope: 10 }] })
    expect(fila.adjusted_gross).toBe(bruto - 1)
  })

  it('ronda de 18 con sólo el back 9 jugado: CH de 9 hoyos con los MISMOS ratings que el diferencial y SI 1..9 (P2-a)', async () => {
    const back: Record<number, number> = {}
    for (let h = 10; h <= 18; h++) back[h] = PAR[h] + 1
    back[17] = 12
    const sb = conCatalogo(12)
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), back))
    const fila = filaInsertada(sb)
    const aj = ajusteDe(fila) as { course_hcp: number; hoyos_reparto: number }
    expect(aj.hoyos_reparto).toBe(9)
    // El diferencial de esta tarjeta usa CR/2 = 35.65 y slope 128 (la ronda es de 18:
    // sin rating de 9 resuelto). El tope usa ESOS: round(6 × 128/113 + (35.65 − 36)) = 6.
    expect(aj.course_hcp).toBe(6)
    expect(fila.diferencial).toBeCloseTo(((fila.adjusted_gross as number) - 35.65) * 113 / 128 * 2, 2)
    // 6 golpes en SI 1..6 de la vuelta: el 17 (SI 8 de 9) no recibe → tope 5 + 2 = 7.
    expect(aj).toMatchObject({ hoyos_topados: [{ hoyo: 17, gross: 12, tope: 7 }] })
  })

  it('sin catálogo de hoyos: el par 4 de relleno no topa nada (ajustado = bruto)', async () => {
    const sb = conCatalogo(12, { course_holes: { data: [] } })
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), conDesastre))
    const fila = filaInsertada(sb)
    expect(fila.adjusted_gross).toBe(bruto)
    expect(fila.diferencial).toBeCloseTo((bruto - 71.3) * 113 / 128, 2)
    expect(ajusteDe(fila).si_fuente).toBe('desconocido')
  })

  it('si el catálogo no responde, la ronda se guarda igual con el diferencial sobre el bruto y se reporta (3)', async () => {
    const sb = conCatalogo(12, { course_holes: () => { throw new Error('red caída') } })
    const r = await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), conDesastre))
    expect(r.status).toBe('insertada')
    const fila = filaInsertada(sb)
    expect(fila.adjusted_gross).toBe(bruto)
    expect(fila.diferencial).toBeCloseTo((bruto - 71.3) * 113 / 128, 2)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'ajuste-whs.catalogo' }))
  })

  it('sin índice declarado: el tope usa el índice del día de la ronda, no el de hoy del perfil', async () => {
    const sb = conCatalogo(25, {
      indice_historial: { data: [{ indice: 12, fecha: '2026-09-20T12:00:00Z' }, { indice: 25, fecha: '2026-10-15T12:00:00Z' }] },
    })
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), conDesastre))
    expect(ajusteDe(filaInsertada(sb))).toMatchObject({ indice: 12, course_hcp: 13, hoyos_topados: [{ hoyo: 4, gross: 11, tope: 8 }] })
  })

  it('si leer el índice lanza, la ronda se guarda sin ajuste (bruto) y se reporta (3)', async () => {
    const sb = conCatalogo(12, { profiles: () => { throw new Error('red caída') } })
    const r = await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), conDesastre))
    expect(r.status).toBe('insertada')
    const fila = filaInsertada(sb)
    expect(fila.adjusted_gross).toBeNull()
    expect(fila.diferencial).toBeCloseTo((bruto - 71.3) * 113 / 128, 2)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'ronda-libre.tope-whs' }))
  })

  it('bola compartida: sin ajuste ni diferencial, y no consulta hoyos', async () => {
    const sb = fakeSupabase({ course_tees: { data: TEE }, historical_rounds: {} })
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(null, 'scramble'), conDesastre))
    const fila = filaInsertada(sb)
    expect(fila.adjusted_gross).toBeNull()
    expect(fila.diferencial).toBeNull()
    expect((fila.metadata as Record<string, unknown>).ajuste_whs).toBeUndefined()
    expect(sb.llamadas.some(l => l.tabla === 'course_holes')).toBe(false)
  })

  it('el mínimo de hoyos sigue mandando: 3 hoyos no tienen diferencial aunque se topen', async () => {
    const sb = conCatalogo(12)
    await guardarTarjetaEnHistorial(sb as never, base(conJugador(null), { 1: 4, 2: 4, 4: 11 }))
    const fila = filaInsertada(sb)
    expect(fila.diferencial).toBeNull()
    // 3 hoyos no alcanzan para un course handicap de 9 creíble: sin CH, tope par + 5 (10).
    expect(fila.adjusted_gross).toBe(4 + 4 + 10)
  })
})

describe('finalizar y después corregir un hoyo: el ajuste de los demás no cambia (#545 P1-a, P1-c)', () => {
  const CATALOGO = Object.entries(PAR).map(([n, par]) => ({ numero: Number(n), par, stroke_index: Number(n), recorrido: null }))
  const CANCHA = { slope_rating: 128, course_rating: 71.3, par_total: 72 }
  const conJugador = { ...ronda, ronda_libre_jugadores: [{ id: 'p1', nombre: 'Ana', handicap: null, user_id: 'u1', scores: {}, tees: null }] } as never
  const input = (scores: Record<number, number>, parMap: Record<number, number>) => ({
    ronda: conJugador as typeof ronda, jugador: { id: 'p1', tees: null }, userId: 'u1', scores, scoresPorJugador: {},
    hoyos: hoyosDeLaRonda(1, 18), parMap, ratingsPorTee: new Map() as RatingsPorTee,
  })
  /** Edita la fila recién insertada: la lectura devuelve esa fila; el UPDATE se captura. */
  const editar = async (fila: Record<string, unknown>, tablas: Record<string, Respuesta>, scores: (number | null)[]) => {
    const sb = fakeSupabase({
      ...tablas,
      historical_rounds: c => c.some(x => x[0] === 'update') ? { data: [{ id: 'h1' }] } : { data: { ...fila, user_id: 'u1', import_source: null } },
    })
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores })
    const up = sb.llamadas.filter(l => l.tabla === 'historical_rounds').map(l => l.cadena.find(c => c[0] === 'update')).find(Boolean)!
    return up[1][0] as Record<string, unknown>
  }
  const insertada = (sb: ReturnType<typeof fakeSupabase>) =>
    (insercion(sb).cadena[0] as [string, [Record<string, unknown>]])[1][0]

  it('cancha sin catálogo: el 9 en un hoyo de par de relleno no se topa ni al finalizar ni al editar otro hoyo', async () => {
    const PAR4 = Object.fromEntries(Object.keys(PAR).map(h => [Number(h), 4]))
    const tablas = { course_tees: { data: TEE }, courses: { data: CANCHA }, course_holes: { data: [] }, profiles: { data: { indice: 12 } } }
    const scores: Record<number, number> = { ...scores18, 4: 9 }
    const sb = fakeSupabase({ ...tablas, historical_rounds: {} })
    await guardarTarjetaEnHistorial(sb as never, input(scores, PAR4))
    const fila = insertada(sb)
    expect(fila.adjusted_gross).toBe(fila.total_gross)
    const nuevos = (fila.scores as number[]).slice(); nuevos[0] += 1
    const u = await editar(fila, tablas, nuevos)
    expect(u.adjusted_gross).toBe(u.total_gross)
    expect((u.metadata as { ajuste_whs: { hoyos_topados: unknown[] } }).ajuste_whs.hoyos_topados).toEqual([])
  })

  it('editar usa el índice con que se finalizó, aunque el perfil haya cambiado', async () => {
    const tablas = { course_tees: { data: TEE }, courses: { data: CANCHA }, course_holes: { data: CATALOGO } }
    const sb = fakeSupabase({ ...tablas, profiles: { data: { indice: 12 } }, historical_rounds: {} })
    await guardarTarjetaEnHistorial(sb as never, input({ ...scores18, 4: 11 }, PAR))
    const fila = insertada(sb)
    const nuevos = (fila.scores as number[]).slice(); nuevos[0] += 1
    const u = await editar(fila, { ...tablas, profiles: { data: { indice: 25 } } }, nuevos)
    expect((u.metadata as { ajuste_whs: Record<string, unknown> }).ajuste_whs).toMatchObject({ indice: 12, course_hcp: 13, hoyos_topados: [{ hoyo: 4, gross: 11, tope: 8 }] })
    expect(u.adjusted_gross).toBe(Number(fila.adjusted_gross) + 1)
  })
})

describe('fetchIndicesDeUsuario', () => {
  it('los dos índices del perfil: Federación y Golfers+', async () => {
    const sb = fakeSupabase({ profiles: { data: { indice: 18, indice_golfers: 17.2 } } })
    expect(await fetchIndicesDeUsuario(sb as never, 'u1')).toEqual({ federacion: 18, golfers: 17.2 })
    // El cliente falso devuelve lo que se le da: se afirma que se PIDEN las dos columnas.
    expect(sb.llamadas[0]).toMatchObject({ tabla: 'profiles' })
    expect(sb.llamadas[0].cadena).toContainEqual(['select', ['indice, indice_golfers']])
    expect(await fetchIndicesDeUsuario(fakeSupabase({ profiles: { data: { indice: 18, indice_golfers: null } } }) as never, 'u1'))
      .toEqual({ federacion: 18, golfers: null })
  })
  it('lectura fallida: null (el aviso no inventa un número)', async () => {
    expect(await fetchIndicesDeUsuario(fakeSupabase({ profiles: { data: null } }) as never, 'u1')).toBeNull()
    expect(await fetchIndicesDeUsuario(fakeSupabase({ profiles: { data: null, error: { code: '500' } } }) as never, 'u1')).toBeNull()
  })
})

describe('recalcularIndiceGolfers', () => {
  it('éxito al primer intento', async () => {
    const sb = fakeSupabase({})
    expect(await recalcularIndiceGolfers(sb as never, 'u1', { reintentos: 3 })).toBe(true)
    expect(sb.rpc).toHaveBeenCalledTimes(1)
    expect(sb.rpc).toHaveBeenCalledWith('calcular_indice_golfers', { p_user_id: 'u1' })
    expect(captureError).not.toHaveBeenCalled()
  })

  it('reintenta con backoff y reporta sólo si agota los intentos', async () => {
    vi.useFakeTimers()
    try {
      let n = 0
      const sb = fakeSupabase({}, () => { n++; return { error: { code: '08006', message: 'red' } } })
      const p = recalcularIndiceGolfers(sb as never, 'u1', { reintentos: 3, context: 'x' })
      await vi.runAllTimersAsync()
      expect(await p).toBe(false)
      expect(n).toBe(3)
      expect(captureError).toHaveBeenCalledTimes(1)
      expect(captureError.mock.calls[0][1]).toMatchObject({ context: 'x', level: 'error', meta: { historicalUserId: 'u1', attempts: 3 } })
    } finally {
      vi.useRealTimers()
    }
  })

  it('un solo intento (scorer de grupo): falla → reporta sin esperar', async () => {
    const sb = fakeSupabase({}, () => ({ error: { code: '08006', message: 'red' } }))
    expect(await recalcularIndiceGolfers(sb as never, 'u1')).toBe(false)
    expect(sb.rpc).toHaveBeenCalledTimes(1)
    expect(captureError).toHaveBeenCalledTimes(1)
  })
})

describe('actualizarNivelDelJugador', () => {
  it('si el conteo falla no escribe: un nivel 4 no puede quedar en Rookie por mala señal', async () => {
    const sb = fakeSupabase({ historical_rounds: { error: { code: '' } }, profiles: {} })
    await actualizarNivelDelJugador(sb as never, 'u1')
    expect(sb.llamadas.some(l => l.tabla === 'profiles')).toBe(false)
  })
  it('cuenta rondas de 90 días y escribe nivel con vigencia de 60 días', async () => {
    const sb = fakeSupabase({ historical_rounds: { count: 7 }, profiles: {} })
    await actualizarNivelDelJugador(sb as never, 'u1')
    const upd = sb.llamadas.find(l => l.tabla === 'profiles')!
    const [metodo, [payload]] = upd.cadena[0] as [string, [Record<string, unknown>]]
    expect(metodo).toBe('update')
    expect(payload.nivel).toBe(3) // 6..11 rondas → Jugador Activo
    expect(upd.cadena[1]).toEqual(['eq', ['id', 'u1']])
    const cnt = sb.llamadas.find(l => l.tabla === 'historical_rounds')!
    expect(cnt.cadena[0]).toEqual(['select', ['*', { count: 'exact', head: true }]])
  })
})

describe('fetchNombreDeEquipoDelJugador', () => {
  it('nombre del equipo o null', async () => {
    const sb = fakeSupabase({ ronda_equipo_jugadores: { data: { ronda_equipos: { nombre: 'Cóndores' } } } })
    expect(await fetchNombreDeEquipoDelJugador(sb as never, 'r1', 'p1')).toBe('Cóndores')
    expect(await fetchNombreDeEquipoDelJugador(fakeSupabase({ ronda_equipo_jugadores: { data: null } }) as never, 'r1', 'p1')).toBeNull()
  })
})

describe('recalcularIndiceGolfers — reporte del scorer de grupo', () => {
  it('context / level / meta del caller llegan a captureError (antes el error se descartaba)', async () => {
    const sb = fakeSupabase({}, () => ({ error: { code: 'P0001', message: 'boom' } }))
    const ok = await recalcularIndiceGolfers(sb as never, 'u9', {
      context: 'score_grupo_finalize.calcular_indice', level: 'warning', meta: { codigo: 'ABC', userId: 'u9' },
    })
    expect(ok).toBe(false)
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(captureError.mock.calls[0][0]).toMatchObject({ code: 'P0001' })
    expect(captureError.mock.calls[0][1]).toEqual({
      context: 'score_grupo_finalize.calcular_indice',
      level: 'warning',
      meta: { historicalUserId: 'u9', attempts: 1, codigo: 'ABC', userId: 'u9' },
    })
  })
})

describe('recalcularIndiceGolfers — 42501 (sin permiso) corta el reintento', () => {
  it('con 3 intentos configurados, un 42501 reporta de inmediato y no espera el backoff', async () => {
    vi.useFakeTimers()
    try {
      let n = 0
      const sb = fakeSupabase({}, () => { n++; return { error: { code: PG_INSUFFICIENT_PRIVILEGE, message: 'permission denied' } } })
      const p = recalcularIndiceGolfers(sb as never, 'u1', { reintentos: 3 })
      // Sin avanzar timers: si reintentara, la promesa quedaría colgada en el backoff de 1s.
      expect(await p).toBe(false)
      expect(n).toBe(1)
      expect(captureError).toHaveBeenCalledTimes(1)
      expect(captureError.mock.calls[0][0]).toMatchObject({ code: '42501' })
      expect(captureError.mock.calls[0][1]).toMatchObject({ meta: { historicalUserId: 'u1', attempts: 1 } })
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('un error transitorio seguido de éxito NO reporta (el corte es sólo para 42501)', async () => {
    vi.useFakeTimers()
    try {
      let n = 0
      const sb = fakeSupabase({}, () => { n++; return n === 1 ? { error: { code: '08006', message: 'red' } } : {} })
      const p = recalcularIndiceGolfers(sb as never, 'u1', { reintentos: 3 })
      await vi.runAllTimersAsync()
      expect(await p).toBe(true)
      expect(n).toBe(2)
      expect(captureError).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('fetchRondaParaCierre — ronda borrada vs falla de red', () => {
  it('sin filas (PGRST116) → estado no_existe; otro error → null', async () => {
    const borrada = fakeSupabase({ rondas_libres: { data: null, error: { code: 'PGRST116', message: 'no rows' } } })
    expect(await fetchRondaParaCierre(borrada as never, 'ABC')).toEqual({ estado: 'no_existe', jugadores: [] })
    const red = fakeSupabase({ rondas_libres: { data: null, error: { code: '', message: 'fetch failed' } } })
    expect(await fetchRondaParaCierre(red as never, 'ABC')).toBeNull()
  })
})

describe('tengoTarjetaPorGuardar (Fable LB-I P1-1: reabrir un match de copa cerrado)', () => {
  const ya = (r: { data: unknown; error: unknown }) => {
    const q = { select: () => q, eq: () => q, limit: async () => r }
    return { from: () => q } as never
  }
  const ronda = (scores: Record<string, number>, formato = 'match_play') => ({
    id: 'r1', formato_juego: formato, ronda_libre_jugadores: [{ id: 'j1', user_id: 'u1', scores }, { id: 'j2', user_id: 'u2', scores: { 1: 4 } }],
  })
  it('mi tarjeta con golpes y fuera del historial: true; ya guardada: false', async () => {
    const { tengoTarjetaPorGuardar } = await import('./ronda-libre-finalizar')
    expect(await tengoTarjetaPorGuardar(ya({ data: [], error: null }), ronda({ 1: 5 }), 'u1')).toBe(true)
    expect(await tengoTarjetaPorGuardar(ya({ data: [{ id: 'h' }], error: null }), ronda({ 1: 5 }), 'u1')).toBe(false)
  })
  it('lectura fallida: true (ante la duda se ofrece guardar, como la ronda terminada)', async () => {
    const { tengoTarjetaPorGuardar } = await import('./ronda-libre-finalizar')
    expect(await tengoTarjetaPorGuardar(ya({ data: null, error: { message: 'x' } }), ronda({ 1: 5 }), 'u1')).toBe(true)
  })
  it('sin tarjeta propia, sin golpes, sin sesión o skins: false sin preguntar', async () => {
    const { tengoTarjetaPorGuardar } = await import('./ronda-libre-finalizar')
    const nunca = { from: () => { throw new Error('no debía leer') } } as never
    expect(await tengoTarjetaPorGuardar(nunca, ronda({ 1: 5 }), 'otro')).toBe(false)
    expect(await tengoTarjetaPorGuardar(nunca, ronda({}), 'u1')).toBe(false)
    expect(await tengoTarjetaPorGuardar(nunca, ronda({ 1: 5 }), null)).toBe(false)
    expect(await tengoTarjetaPorGuardar(nunca, ronda({ 1: 5 }, 'skins'), 'u1')).toBe(false)
  })
})
