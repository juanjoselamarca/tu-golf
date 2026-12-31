import { describe, it, expect, vi } from 'vitest'
import { parYSiDeLaRonda, cargarRondaLibreEnVivo, COLUMNAS_RONDA_EN_VIVO } from './ronda-libre'
import { leerIndicesDelCliente } from './indices-de-perfil-lectura'
import { armarEntradaDelJuego, vistaDelJuego } from '@/golf/ronda-libre/juego-de-la-ronda'
import { armarReglasGuardadas, calcularJuegoPersonalizado, crearConfigDePlantilla } from '@/golf/formats/personalizado'

const captureError = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/lib/error-tracking', () => ({ captureError }))

vi.mock('@/golf/core/course-handicap', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/golf/core/course-handicap')>()
  return {
    ...real,
    resolverCourseData: vi.fn(async () => null),
    resolverCourseHandicap: vi.fn((index: number) => Math.round(index)),
    resolverHandicapDisplayDeRonda: vi.fn(async (index: number) => Math.round(index) + 100),
  }
})

const CANCHA_9 = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: i === 2 ? 3 : i === 3 ? 5 : 4, stroke_index: i + 1 }))

describe('parYSiDeLaRonda (pura)', () => {
  it('sin catálogo: mapas vacíos y par estándar', () => {
    expect(parYSiDeLaRonda([], 18)).toEqual({ parMap: {}, siMap: {}, parTotal: 72 })
    expect(parYSiDeLaRonda([], 9)).toEqual({ parMap: {}, siMap: {}, parTotal: 36 })
  })

  it('cancha de 9 en ronda de 18: dos vueltas (hoyo 12 = hoyo 3), par 72', () => {
    const r = parYSiDeLaRonda(CANCHA_9, 18)
    expect(Object.keys(r.parMap)).toHaveLength(18)
    expect(r.parMap[12]).toBe(3)
    expect(r.parMap[13]).toBe(5)
    expect(r.parTotal).toBe(72)
    // SI permutación 1..18
    expect(Object.values(r.siMap).sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
  })

  // QA Timba 17-nov (ronda 251825): una ronda de 9 desde el 10 en una cancha de 18 rankeaba el SI sobre 1..9 —
  // hoyos que no se juegan— y el siMap salía sin 10..18. La Timba neto no calculaba ("faltan datos de la cancha") y
  // el leaderboard repartía los golpes por número de hoyo (10, 11, 12…) en vez de por dificultad.
  const CANCHA_18 = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: [7, 6, 1, 9, 4, 2, 8, 3, 5, 10, 18, 12, 14, 16, 11, 13, 15, 17][i] }))
  it('9 hoyos desde el 10: SI de los hoyos 10..18 (los que se juegan), permutación 1..9 en su orden de dificultad', () => {
    const r = parYSiDeLaRonda(CANCHA_18, 9, 10)
    expect(Object.keys(r.siMap).map(Number).sort((a, b) => a - b)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
    // SI de catálogo 10,18,12,14,16,11,13,15,17 → rango 1,9,3,5,7,2,4,6,8
    expect([10, 11, 12, 13, 14, 15, 16, 17, 18].map(h => r.siMap[h])).toEqual([1, 9, 3, 5, 7, 2, 4, 6, 8])
  })
  it('9 hoyos con salida en el 14: hoyos 14..18 y 1..4', () => {
    const r = parYSiDeLaRonda(CANCHA_18, 9, 14)
    expect(Object.keys(r.siMap).map(Number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 14, 15, 16, 17, 18])
    expect(Object.values(r.siMap).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
  it('9 hoyos desde el 1 y 18 desde el 10: igual que antes', () => {
    expect(parYSiDeLaRonda(CANCHA_18, 9, 1).siMap).toEqual(parYSiDeLaRonda(CANCHA_18, 9).siMap)
    expect(parYSiDeLaRonda(CANCHA_18, 18, 10).siMap).toEqual(parYSiDeLaRonda(CANCHA_18, 18).siMap)
  })
  it('la Timba neto de 9 desde el 10 arma el juego y reparte los golpes por dificultad (el bug de QA, compuesto)', () => {
    const { parMap, siMap } = parYSiDeLaRonda(CANCHA_18, 9, 10)
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(x => `00000000-0000-4000-8000-00000000000${x}`)
    const ids = [a, b, c, d]
    const r = armarEntradaDelJuego({
      reglasJuego: armarReglasGuardadas({ ...crearConfigDePlantilla('dos_cero_dos'), modo: 'neto' }, ids),
      ronda: { holes: 9, hoyo_inicio: 10, estado: 'en_curso' },
      jugadores: ids.map(id => ({ id, scores: {} })),
      mapasHandicap: { courseHcpMap: { [a]: 3, [b]: 0, [c]: 9, [d]: 5 }, sinIndice: [] },
      parMap, siMap, marcas: [], retiros: [],
    })
    expect(r.ok ? 'ok' : r.motivo).toBe('ok')
    if (!r.ok) return
    const golpes = vistaDelJuego(r.entrada, r.jugadorIds, calcularJuegoPersonalizado(r.entrada), {}).golpesRecibidos
    // CH 3: los hoyos de SI de catálogo 10, 11 y 12 → 10, 15 y 12 (no 10, 11, 12 por número).
    expect(Object.entries(golpes[a] ?? {}).filter(([, g]) => g > 0).map(([h]) => Number(h)).sort((x, y) => x - y)).toEqual([10, 12, 15])
    expect(Object.values(golpes[c] ?? {}).reduce((x, y) => x + y, 0)).toBe(9)
  })

  it('SI corrupto (duplicados) sale normalizado a permutación válida', () => {
    const corrupto = CANCHA_9.map(h => ({ ...h, stroke_index: 1 }))
    const r = parYSiDeLaRonda(corrupto, 9)
    expect(Object.values(r.siMap).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(r.parTotal).toBe(36)
  })
})

/** Supabase falso: cada `from(tabla)` resuelve con lo dado, sea cual sea la cadena. */
// `maybe`: lo que devuelve `.maybeSingle()` de esa tabla si difiere del resto (la carta de la tabla de SI de un match).
function fakeSupabase(tablas: Record<string, { data: unknown; error?: unknown; rechaza?: unknown; maybe?: { data: unknown; error?: unknown } }>) {
  const consultas: string[] = []
  const builder = (res: { data: unknown; error: unknown }, rechaza?: unknown, maybe?: { data: unknown; error?: unknown }): unknown => {
    const b: unknown = new Proxy({}, {
      get(_t, k) {
        if (k === 'then') {
          const p = rechaza !== undefined ? Promise.reject(rechaza) : Promise.resolve(res)
          return (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => p.then(ok, ko)
        }
        if (k === 'maybeSingle' && maybe) return async () => ({ data: maybe.data, error: maybe.error ?? null })
        if (k === 'single' || k === 'maybeSingle') return async () => res
        return () => b
      },
    })
    return b
  }
  return {
    consultas,
    from(tabla: string) {
      consultas.push(tabla)
      const t = tablas[tabla]
      return builder({ data: t?.data ?? null, error: t?.error ?? null }, t?.rechaza, t?.maybe)
    },
  }
}

const RONDA = {
  id: 'r1', codigo: 'ABC123', course_name: 'Los Leones', course_id: null, tees: 'azul', holes: 18, hoyo_inicio: 1,
  fecha: '2026-10-08', estado: 'en_curso', modo_juego: 'neto', formato_juego: 'stroke_play', admin_mode: false,
  admin_user_id: null, creador_id: 'u1', recorridos: null,
  ronda_libre_jugadores: [
    { id: 'j1', nombre: 'Ana', user_id: 'u1', scores: { 1: 4 }, handicap: null, tees: null },
    { id: 'j2', nombre: 'Bea', user_id: null, scores: { 1: 5 }, handicap: 12.4, tees: null },
    { id: 'j3', nombre: 'Caro', user_id: null, scores: {}, handicap: null, tees: null },
  ],
}

describe('cargarRondaLibreEnVivo', () => {
  it('el índice del perfil se lee SÓLO con el lector inyectado; las tablas públicas con el cliente anónimo', async () => {
    const anon = fakeSupabase({ rondas_libres: { data: RONDA } })
    const indices = fakeSupabase({ profiles: { data: [{ id: 'u1', indice: 9.6 }] } })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', leerIndicesDelCliente(indices as never), { respuestaPublica: false })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    expect(anon.consultas).not.toContain('profiles')
    expect(indices.consultas).toEqual(['profiles'])
    expect(r.courseHcpMap).toEqual({ j1: 10, j2: 12, j3: 0 })
    expect(r.displayHcpMap).toEqual({ j1: 110, j2: 112, j3: 100 })
    expect(r.sinIndice).toEqual(['j3'])
    expect(r.equipos).toEqual([])
    expect(r.parMap).toEqual({})
  })

  // Juanjo 8-dic «Neto en copas» y 28-dic (el espectador sin cuenta ve todo): en la respuesta pública toda fila con
  // hándicap puntúa con él; el inscrito con cuenta, con el índice de su inscripción (está en la fila), en toda modalidad.
  it('respuesta pública: el inscrito puntúa con el índice de su inscripción, en la copa y en stroke play', async () => {
    const inscritos = [
      { id: 'j1', nombre: 'Ana', user_id: 'u1', scores: { 1: 4 }, handicap: 12.7, handicap_de_inscripcion: true, tees: null },
      { id: 'j2', nombre: 'Bea', user_id: 'u2', scores: { 1: 5 }, handicap: 17.8, handicap_de_inscripcion: true, tees: null },
    ]
    const match = fakeSupabase({ rondas_libres: { data: { ...RONDA, formato_juego: 'match_play', ronda_libre_jugadores: inscritos } } })
    const r = await cargarRondaLibreEnVivo(match as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    expect(match.consultas).not.toContain('profiles')
    expect(r.courseHcpMap).toEqual({ j1: 13, j2: 18 })
    expect(r.sinIndice).toEqual([])

    const medal = await cargarRondaLibreEnVivo(fakeSupabase({ rondas_libres: { data: { ...RONDA, ronda_libre_jugadores: inscritos } } }) as never, 'ABC123', null, { respuestaPublica: true })
    if (medal.status !== 'ok') throw new Error(medal.status)
    expect(medal.courseHcpMap).toEqual({ j1: 13, j2: 18 })
    expect(medal.sinIndice).toEqual([])

    // Con sesión (lector de perfiles) nada cambia: el inscrito ya puntuaba con su índice.
    const conSesion = await cargarRondaLibreEnVivo(fakeSupabase({ rondas_libres: { data: { ...RONDA, ronda_libre_jugadores: inscritos } } }) as never, 'ABC123', leerIndicesDelCliente(fakeSupabase({ profiles: { data: [] } }) as never), { respuestaPublica: false })
    if (conSesion.status !== 'ok') throw new Error(conSesion.status)
    expect(conSesion.courseHcpMap).toEqual({ j1: 13, j2: 18 })
  })

  it('ronda de 9 desde el 10 con cancha: el siMap trae los hoyos 10..18 (cablea hoyo_inicio)', async () => {
    const CANCHA = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: 18 - i, recorrido: null }))
    const anon = fakeSupabase({ rondas_libres: { data: { ...RONDA, course_id: 'c1', holes: 9, hoyo_inicio: 10 } }, course_holes: { data: CANCHA } })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', leerIndicesDelCliente(fakeSupabase({ profiles: { data: [] } }) as never), { respuestaPublica: false })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    expect(Object.keys(r.siMap).map(Number).sort((a, b) => a - b)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
    expect(r.siMap[18]).toBe(1)
  })

  // Copas del LB Open (Juanjo 8-dic): la tarjeta de una copa de 9 hoyos muestra el HCP de los 9 que se juegan; una
  // ronda libre de 9 hoyos (sin grupo de torneo) sigue a 18. Mismo predicado que el scorer y el board (Fable #1031,
  // 3ª vuelta): se consulta toda ronda de 9 hoyos, lleve o no la marca de inscripción; una de 18 no consulta.
  const NUEVE = { ...RONDA, course_id: 'c1', holes: 9, formato_juego: 'match_play' }
  // Tarjeta armada desde la inscripción de un torneo (`esTarjetaDeInscripcionDeTorneo`).
  const TARJETA_NUEVE = { ...NUEVE, id: 'r-escala', ronda_libre_jugadores: NUEVE.ronda_libre_jugadores.map(j => ({ ...j, handicap_de_inscripcion: true })) }
  const RYDER = { hole_count: 9, formato_juego: 'match_play', format: 'match_play', hoyo_inicio: 1 }
  // La copa pública falla cerrado sin los hoyos de su cancha (#1037 P1-2): sus fixtures traen la cancha.
  const HOYOS_C1 = { course_holes: { data: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1, recorrido: null })) } }

  // Fable #1037 P1-2: la respuesta pública de una copa queda en el CDN. Cada lectura que arma su neto falla CERRADO:
  // sin los hoyos (error o cancha vacía) → status error (503 no-store); los ratings se piden con `lanzarSiFalla`.
  // Fable #1037 v2: solo un error de SEÑAL da 503 (el visor conserva lo último bueno). Una falla permanente (cancha sin
  // hoyos, permiso caído en hoyos o ratings) daría 503 en cada poll: la copa sale solo bruto, fuera del CDN, y avisa una vez.
  it('copa pública: señal caída en hoyos o ratings → error; falla permanente o cancha vacía → solo bruto, avisa una vez', async () => {
    const { resolverCourseData } = await import('@/golf/core/course-handicap')
    const { LecturaFallidaError } = await import('@/lib/red/lectura-fallida')
    const { datosRondaLibrePublicos } = await import('@/lib/data/tournaments/vista-publica')
    const grupos = { tournament_groups: { data: [{ ronda_libre_id: 'r-escala', tournaments: RYDER }] } }
    const avisos = () => captureError.mock.calls.filter(c => (c as unknown as [unknown, { context?: string }])[1]?.context === 'data.cargarRondaLibreEnVivo.netoPublico')
    const enBruto = (r: Awaited<ReturnType<typeof cargarRondaLibreEnVivo>>) => {
      expect(r.status).toBe('ok')
      if (r.status !== 'ok') return
      expect(r.netoPublicoSinLeer).toBeTruthy()
      const pub = datosRondaLibrePublicos(r)
      expect(pub.vista.soloBruto).toBe(true)
      expect(pub.courseHcpMap).toEqual({})
    }

    const caida = fakeSupabase({ ...grupos, rondas_libres: { data: TARJETA_NUEVE }, course_holes: { data: null, error: { code: '57014', message: 'statement timeout' } } })
    expect((await cargarRondaLibreEnVivo(caida as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('error')
    vi.mocked(resolverCourseData).mockRejectedValueOnce(new LecturaFallidaError('ratings', '57014'))
    expect((await cargarRondaLibreEnVivo(fakeSupabase({ ...grupos, ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE } }) as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('error')

    captureError.mockClear()
    const sinPermiso = () => fakeSupabase({ ...grupos, rondas_libres: { data: TARJETA_NUEVE }, course_holes: { data: null, error: { code: '42501', message: 'permission denied' } } })
    enBruto(await cargarRondaLibreEnVivo(sinPermiso() as never, 'ABC123', null, { respuestaPublica: true }))
    enBruto(await cargarRondaLibreEnVivo(sinPermiso() as never, 'ABC123', null, { respuestaPublica: true }))
    expect(avisos()).toHaveLength(1)
    const vacia = fakeSupabase({ ...grupos, rondas_libres: { data: TARJETA_NUEVE }, course_holes: { data: [] } })
    enBruto(await cargarRondaLibreEnVivo(vacia as never, 'ABC123', null, { respuestaPublica: true }))
    vi.mocked(resolverCourseData).mockRejectedValueOnce(new LecturaFallidaError('ratings', '42501'))
    enBruto(await cargarRondaLibreEnVivo(fakeSupabase({ ...grupos, ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE } }) as never, 'ABC123', null, { respuestaPublica: true }))
    // Tabla de SI del match sin permiso (42501): en la copa pública no cae en silencio a la carta de la ronda; solo bruto.
    const siSinPermiso = { data: TARJETA_NUEVE, maybe: { data: null, error: { code: '42501', message: 'permission denied for column si_course_id' } } }
    enBruto(await cargarRondaLibreEnVivo(fakeSupabase({ ...grupos, ...HOYOS_C1, rondas_libres: siSinPermiso }) as never, 'ABC123', null, { respuestaPublica: true }))
    // 28-dic: toda ronda neto publica su neto completo, también la suelta (sin la marca de inscripción): el mismo error
    // tampoco cae en silencio a la carta de la ronda; solo bruto. Para la ruta con sesión (`/hcp`) se tolera como siempre.
    enBruto(await cargarRondaLibreEnVivo(fakeSupabase({ ...HOYOS_C1, tournament_groups: { data: [] }, rondas_libres: { ...siSinPermiso, data: NUEVE } }) as never, 'ABC123', null, { respuestaPublica: true }))
    const suelta42501 = await cargarRondaLibreEnVivo(fakeSupabase({ ...HOYOS_C1, tournament_groups: { data: [] }, rondas_libres: { ...siSinPermiso, data: NUEVE } }) as never, 'ABC123', null, { respuestaPublica: false })
    expect(suelta42501.status).toBe('ok')
    if (suelta42501.status === 'ok') expect(suelta42501.netoPublicoSinLeer).toBeNull()
    // Y con señal caída en esa misma lectura: 503 (error), no bruto.
    const siTimeout = { data: TARJETA_NUEVE, maybe: { data: null, error: { code: '57014', message: 'statement timeout' } } }
    expect((await cargarRondaLibreEnVivo(fakeSupabase({ ...grupos, ...HOYOS_C1, rondas_libres: siTimeout }) as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('error')

    vi.mocked(resolverCourseData).mockClear()
    expect((await cargarRondaLibreEnVivo(fakeSupabase({ ...grupos, ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE } }) as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('ok')
    expect(vi.mocked(resolverCourseData).mock.calls.length).toBeGreaterThan(0)
    expect(vi.mocked(resolverCourseData).mock.calls.every(c => c[6]?.lanzarSiFalla === true)).toBe(true)
    // Una lectura buena vuelve a armar el aviso.
    captureError.mockClear()
    enBruto(await cargarRondaLibreEnVivo(sinPermiso() as never, 'ABC123', null, { respuestaPublica: true }))
    expect(avisos()).toHaveLength(1)
    // Fuera de la respuesta pública de una ronda neto (con sesión, o una ronda gross) se degrada como siempre.
    vi.mocked(resolverCourseData).mockClear()
    const suelta = fakeSupabase({ rondas_libres: { data: NUEVE }, tournament_groups: { data: [] }, course_holes: { data: [] } })
    expect((await cargarRondaLibreEnVivo(suelta as never, 'ABC123', null, { respuestaPublica: false })).status).toBe('ok')
    const gross = fakeSupabase({ rondas_libres: { data: { ...NUEVE, modo_juego: 'gross' } }, tournament_groups: { data: [] }, course_holes: { data: [] } })
    expect((await cargarRondaLibreEnVivo(gross as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('ok')
    expect(vi.mocked(resolverCourseData).mock.calls.length).toBeGreaterThan(0)
    expect(vi.mocked(resolverCourseData).mock.calls.every(c => !c[6]?.lanzarSiFalla)).toBe(true)
  })

  // Fable (espectador torneo, 30-dic): el match de un grupo (copa y llave del torneo) va al en vivo del torneo, en el
  // CDN, y al push. Con `falloCerrado` toda lectura del neto que falle da error, también una falla permanente: nunca el
  // bruto de reemplazo ni golpes repartidos con round(índice).
  it('falloCerrado: hoyos, ratings o carta de SI caídos (señal o permanente), o la cancha sin hoyos → error; sin él, la misma lectura degrada', async () => {
    const { resolverCourseData } = await import('@/golf/core/course-handicap')
    const { LecturaFallidaError } = await import('@/lib/red/lectura-fallida')
    const grupos = { tournament_groups: { data: [{ ronda_libre_id: 'r-escala', tournaments: RYDER }] } }
    const cargar = (sb: unknown, falloCerrado: boolean) =>
      cargarRondaLibreEnVivo(sb as never, 'ABC123', null, { respuestaPublica: false, falloCerrado })
    const PERMISO = { code: '42501', message: 'permission denied' }
    const TIMEOUT = { code: '57014', message: 'statement timeout' }
    for (const error of [PERMISO, TIMEOUT]) {
      const hoyosCaidos = () => fakeSupabase({ ...grupos, rondas_libres: { data: TARJETA_NUEVE }, course_holes: { data: null, error } })
      expect((await cargar(hoyosCaidos(), true)).status, `hoyos ${error.code}`).toBe('error')
      expect((await cargar(hoyosCaidos(), false)).status, `hoyos ${error.code} sin falloCerrado`).toBe('ok')
      // La carta de SI del match (`maybeSingle` de rondas_libres) sí arma el neto: falla cerrado.
      const siCaido = () => fakeSupabase({ ...grupos, ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE, maybe: { data: null, error } } })
      expect((await cargar(siCaido(), true)).status, `carta de SI ${error.code}`).toBe('error')
    }
    // Una ronda con cancha cuyo catálogo llega vacío (sin error): sin SI el match se reparte los golpes al azar.
    const canchaVacia = () => fakeSupabase({ ...grupos, rondas_libres: { data: TARJETA_NUEVE }, course_holes: { data: [] } })
    expect((await cargar(canchaVacia(), true)).status, 'cancha sin hoyos').toBe('error')
    expect((await cargar(canchaVacia(), false)).status, 'cancha sin hoyos sin falloCerrado').toBe('ok')
    const sana = () => fakeSupabase({ ...grupos, ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE } })
    vi.mocked(resolverCourseData).mockClear()
    expect((await cargar(sana(), true)).status).toBe('ok')
    expect(vi.mocked(resolverCourseData).mock.calls.length).toBeGreaterThan(0)
    expect(vi.mocked(resolverCourseData).mock.calls.every(c => c[6]?.lanzarSiFalla === true)).toBe(true)
    vi.mocked(resolverCourseData).mockImplementationOnce(async (...a: unknown[]) => {
      if ((a[6] as { lanzarSiFalla?: boolean } | undefined)?.lanzarSiFalla) throw new LecturaFallidaError('ratings', '42501')
      return null
    })
    expect((await cargar(sana(), true)).status, 'ratings 42501').toBe('error')
  })

  // Fable (espectador torneo, vuelta 2): la escala del HCP visible es solo display y el match no la usa. Con
  // `falloCerrado` una falla PERMANENTE no tumba el match (tumbaba la reconciliación de la llave): sigue con la de 18
  // y lo marca. Por señal sigue dando error, igual que sin `falloCerrado`.
  it('falloCerrado: la escala del HCP visible caída de forma permanente no tumba el match; por señal, error', async () => {
    // La escala sale de `tournament_groups` (`fetchHoyosDelHcpVisiblePorTarjeta`).
    const escalaCaida = (error: { code: string; message: string }) =>
      fakeSupabase({ ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE }, tournament_groups: { data: null, error } })
    const cargar = (sb: unknown) => cargarRondaLibreEnVivo(sb as never, 'ABC123', null, { respuestaPublica: false, falloCerrado: true })
    const r = await cargar(escalaCaida({ code: '42501', message: 'permission denied' }))
    expect(r.status, 'escala 42501').toBe('ok')
    if (r.status === 'ok') {
      expect(r.escalaDelHcpSinLeer).toBe(true)
      expect(Object.keys(r.siMap).length, 'el match tiene su SI').toBeGreaterThan(0)
    }
    expect((await cargar(escalaCaida({ code: '57014', message: 'statement timeout' }))).status, 'escala 57014').toBe('error')
  })

  // Fable PR1: desde el 28-dic la ronda SUELTA neto (sin torneo) también publica su neto completo, así que una falla
  // permanente tiene que caer al mismo bruto sin caché que la copa, no a un neto degradado ni a 503 en cada poll.
  it('ronda suelta neto pública: falla permanente en hoyos o ratings, o cancha vacía → netoPublicoSinLeer; señal caída → error', async () => {
    const { resolverCourseData } = await import('@/golf/core/course-handicap')
    const { LecturaFallidaError } = await import('@/lib/red/lectura-fallida')
    const { datosRondaLibrePublicos } = await import('@/lib/data/tournaments/vista-publica')
    const SUELTA = { ...NUEVE, id: 'r-suelta', formato_juego: 'stroke_play' }
    const sb = (holes: { data: unknown; error?: unknown }) =>
      fakeSupabase({ rondas_libres: { data: SUELTA }, tournament_groups: { data: [] }, course_holes: holes })
    const cargar = (s: ReturnType<typeof sb>) => cargarRondaLibreEnVivo(s as never, 'ABC123', null, { respuestaPublica: true })
    const avisos = () => captureError.mock.calls.filter(c => (c as unknown as [unknown, { context?: string }])[1]?.context === 'data.cargarRondaLibreEnVivo.netoPublico')
    const enBruto = (r: Awaited<ReturnType<typeof cargarRondaLibreEnVivo>>, falta: 'hoyos' | 'ratings') => {
      expect(r.status).toBe('ok')
      if (r.status !== 'ok') return
      expect(r.netoPublicoSinLeer).toBe(falta)
      const pub = datosRondaLibrePublicos(r)
      expect(pub.vista).toMatchObject({ soloBruto: true, modo: 'gross' })
      expect(pub.courseHcpMap).toEqual({})
      expect(pub.ronda.ronda_libre_jugadores.every(j => j.handicap === null)).toBe(true)
    }
    captureError.mockClear()
    enBruto(await cargar(sb({ data: null, error: { code: '42501', message: 'permission denied' } })), 'hoyos')
    enBruto(await cargar(sb({ data: [] })), 'hoyos')
    vi.mocked(resolverCourseData).mockRejectedValueOnce(new LecturaFallidaError('ratings', '42501'))
    enBruto(await cargar(sb(HOYOS_C1.course_holes)), 'ratings')
    expect(avisos()).toHaveLength(1)
    expect((await cargar(sb({ data: null, error: { code: '57014', message: 'statement timeout' } }))).status).toBe('error')
    vi.mocked(resolverCourseData).mockRejectedValueOnce(new LecturaFallidaError('ratings', '57014'))
    expect((await cargar(sb(HOYOS_C1.course_holes))).status).toBe('error')
    const bien = await cargar(sb(HOYOS_C1.course_holes))
    expect(bien.status).toBe('ok')
    if (bien.status === 'ok') expect(bien.netoPublicoSinLeer).toBeNull()
  })

  it('tarjeta de la copa de 9 → escala de 9, con o sin marca de inscripción; ronda libre de 9 → 18; de 18 no consulta', async () => {
    const { resolverHandicapDisplayDeRonda } = await import('@/golf/core/course-handicap')
    const escalaPedida = () => vi.mocked(resolverHandicapDisplayDeRonda).mock.calls.map(c => c[2].hoyosDelHcpVisible)

    vi.mocked(resolverHandicapDisplayDeRonda).mockClear()
    const copa = fakeSupabase({ ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE }, tournament_groups: { data: [{ ronda_libre_id: 'r-escala', tournaments: RYDER }] } })
    expect((await cargarRondaLibreEnVivo(copa as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('ok')
    expect(copa.consultas).toContain('tournament_groups')
    expect(escalaPedida()).toEqual([9, 9, 9])

    // Tarjeta del torneo SIN la marca (`handicap_de_inscripcion`): la escala la decide el grupo que la apunta.
    vi.mocked(resolverHandicapDisplayDeRonda).mockClear()
    const sinMarca = fakeSupabase({ rondas_libres: { data: { ...NUEVE, id: 'r-escala' } }, tournament_groups: { data: [{ ronda_libre_id: 'r-escala', tournaments: RYDER }] } })
    const rSinMarca = await cargarRondaLibreEnVivo(sinMarca as never, 'ABC123', null, { respuestaPublica: true })
    expect(rSinMarca.status).toBe('ok')
    expect(escalaPedida()).toEqual([9, 9, 9])

    vi.mocked(resolverHandicapDisplayDeRonda).mockClear()
    const libre = fakeSupabase({ rondas_libres: { data: NUEVE }, tournament_groups: { data: [] } })
    expect((await cargarRondaLibreEnVivo(libre as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('ok')
    expect(escalaPedida()).toEqual([18, 18, 18])

    const dieciocho = fakeSupabase({ rondas_libres: { data: { ...NUEVE, holes: 18 } }, tournament_groups: { data: [] } })
    expect((await cargarRondaLibreEnVivo(dieciocho as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('ok')
    expect(dieciocho.consultas).not.toContain('tournament_groups')
  })

  // Fable #1031 P1-B: si la lectura del torneo de la tarjeta falla por señal, la vista en vivo no publica el de 18 como
  // si fuera el de la copa: status error (la ruta responde 503 no-store y el cliente conserva lo que tenía).
  it('tarjeta de 9 sin poder leer su torneo por señal → status error, nunca ok con la escala de 18', async () => {
    const caido = fakeSupabase({ ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE }, tournament_groups: { data: null, error: { code: '57014', message: 'statement timeout' } } })
    expect((await cargarRondaLibreEnVivo(caido as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('error')
  })

  // Con una falla permanente (permisos) un 503 dejaría la vista muerta en cada poll: sigue a 18, marca
  // `escalaDelHcpSinLeer` (la ruta no la deja en el CDN) y avisa una sola vez por tarjeta.
  it('falla permanente de la escala → ok con 18, escalaDelHcpSinLeer y un aviso por caída (una lectura buena lo rearma)', async () => {
    captureError.mockClear()
    const negado = () => fakeSupabase({ ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE }, tournament_groups: { data: null, error: { code: '42501', message: 'permission denied' } } })
    const r = await cargarRondaLibreEnVivo(negado() as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    expect(r.escalaDelHcpSinLeer).toBe(true)
    await cargarRondaLibreEnVivo(negado() as never, 'ABC123', null, { respuestaPublica: true })
    const avisos = () => captureError.mock.calls.filter(c => (c as unknown as [unknown, { context?: string }])[1]?.context === 'data.cargarRondaLibreEnVivo.escala')
    expect(avisos()).toHaveLength(1)
    // Una lectura buena la vuelve a armar: si el permiso cae otra vez, se avisa de nuevo (como el torneo, #1034).
    await cargarRondaLibreEnVivo(fakeSupabase({ ...HOYOS_C1, rondas_libres: { data: TARJETA_NUEVE }, tournament_groups: { data: [{ ronda_libre_id: 'r-escala', tournaments: RYDER }] } }) as never, 'ABC123', null, { respuestaPublica: true })
    await cargarRondaLibreEnVivo(negado() as never, 'ABC123', null, { respuestaPublica: true })
    expect(avisos()).toHaveLength(2)
  })

  it('código inexistente → not_found; error de la base → transient', async () => {
    const vacio = fakeSupabase({ rondas_libres: { data: null, error: { code: 'PGRST116' } } })
    expect((await cargarRondaLibreEnVivo(vacio as never, 'NOPE', null, { respuestaPublica: true })).status).toBe('not_found')
    const caido = fakeSupabase({ rondas_libres: { data: null, error: { code: '57014', message: 'statement timeout' } } })
    expect((await cargarRondaLibreEnVivo(caido as never, 'ABC123', null, { respuestaPublica: true })).status).toBe('transient')
  })

  // #511 — con el error tragado, el jugador quedaba con índice 0 y el neto salía
  // como gross. Discrimina: el código anterior devolvía 'ok' con índice 0.
  it('error al leer perfiles → la carga falla cerrada (error), nunca un índice 0 tragado', async () => {
    const anon = fakeSupabase({ rondas_libres: { data: RONDA } })
    const caido = fakeSupabase({ profiles: { data: null, error: { code: '57014', message: 'statement timeout' } } })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', leerIndicesDelCliente(caido as never), { respuestaPublica: false })
    expect(r.status).toBe('error')
  })
})

describe('cargarRondaLibreEnVivo — la ficha de la cancha viene con la ronda', () => {
  it('la pide en la misma lectura y la entrega: compartir apenas abre la página ya dice el club', async () => {
    expect(COLUMNAS_RONDA_EN_VIVO).toContain('ficha:courses!rondas_libres_course_id_fkey(nombre, fedegolf_club_id)')
    const ficha = { nombre: 'C.G. Los Leones', fedegolf_club_id: 1 }
    const anon = fakeSupabase({ rondas_libres: { data: { ...RONDA, ficha } } })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status === 'ok' && r.ronda.ficha).toEqual(ficha)
  })
})

// Vuelta 2 Fable (P2-4): `fuera_del_hoyo` estaba en COLUMNAS_RONDA_EN_VIVO, que leen TODOS los formatos. Sin la
// columna o su grant en prod, /live caía en cualquier ronda. Ahora se lee aparte y solo en un Skins.
describe('cargarRondaLibreEnVivo — la X del Skins no entra en la lectura compartida', () => {
  it('COLUMNAS_RONDA_EN_VIVO no pide fuera_del_hoyo', () => {
    expect(COLUMNAS_RONDA_EN_VIVO).not.toContain('fuera_del_hoyo')
  })
  it('stroke play: ni consulta la X', async () => {
    const anon = fakeSupabase({ rondas_libres: { data: RONDA } })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status).toBe('ok')
    expect(anon.consultas).not.toContain('ronda_libre_jugadores')
  })
  it('Skins: la X llega a cada jugador por una lectura aparte', async () => {
    const anon = fakeSupabase({
      rondas_libres: { data: { ...RONDA, formato_juego: 'skins' } },
      ronda_libre_jugadores: { data: [{ id: 'j2', fuera_del_hoyo: { 1: true } }] },
    })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    expect(r.ronda.ronda_libre_jugadores.map(j => [j.id, j.fuera_del_hoyo])).toEqual([['j1', null], ['j2', { 1: true }], ['j3', null]])
  })
  it('Skins: si la lectura de la X falla, la vista en vivo sigue (sin la X) y se reporta', async () => {
    captureError.mockClear()
    const anon = fakeSupabase({
      rondas_libres: { data: { ...RONDA, formato_juego: 'skins' } },
      ronda_libre_jugadores: { data: null, error: { code: '42703', message: 'column does not exist' } },
    })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status).toBe('ok')
    expect(captureError).toHaveBeenCalled()
  })
  // Vuelta 3 Fable: la lectura de la X solo miraba `error`; si la promesa se rechazaba (red cortada, fetch abortado),
  // el throw subía al try de afuera y la vista en vivo del Skins caía a transient.
  it('Skins: si la lectura de la X se rechaza, la vista sigue ok (sin la X) y se reporta con su contexto', async () => {
    captureError.mockClear()
    const anon = fakeSupabase({
      rondas_libres: { data: { ...RONDA, formato_juego: 'skins' } },
      ronda_libre_jugadores: { data: null, rechaza: new TypeError('Failed to fetch') },
    })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    expect(r.ronda.ronda_libre_jugadores.map(j => j.fuera_del_hoyo ?? null)).toEqual([null, null, null])
    expect(captureError).toHaveBeenCalledWith(
      expect.any(TypeError),
      expect.objectContaining({ context: 'data.cargarRondaLibreEnVivo.fueraDelHoyo' }),
    )
  })
})

// Revisión PR B (25-nov): con la lectura que tragaba el error, una ronda de equipos de club salía con equipos [] →
// la vista pública la publicaba solo bruto (200 cacheable) y, finalizada, el espectador quedaba pegado en «EMPATE +1».
describe('cargarRondaLibreEnVivo — equipos de una ronda por equipos', () => {
  const SCRAMBLE = { ...RONDA, formato_juego: 'scramble', ronda_libre_jugadores: [RONDA.ronda_libre_jugadores[0]] }
  it('si la lectura de equipos falla: status error (la ruta responde 503 no-store), nunca ok sin equipos', async () => {
    const anon = fakeSupabase({ rondas_libres: { data: SCRAMBLE }, ronda_equipos: { data: null, error: { message: 'statement timeout' } } })
    captureError.mockClear()
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status).toBe('error')
    // La falla queda registrada (no un catch mudo): contexto propio y el código de la ronda.
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'data.cargarRondaLibreEnVivo', meta: { codigo: 'ABC123' } }))
  })
  it('con la lectura bien: los equipos de club llegan con su origen y su HCP', async () => {
    const fila = (id: string, h: number) => ({ id, nombre: id, handicap_equipo: h, handicap_equipo_juego: h, handicap_origen: 'club', scores: { 1: 4 }, ronda_id: 'r1', ronda_equipo_jugadores: [] })
    const anon = fakeSupabase({ rondas_libres: { data: SCRAMBLE }, ronda_equipos: { data: [fila('Ross', 8), fila('Lamarca', 6)] } })
    const r = await cargarRondaLibreEnVivo(anon as never, 'ABC123', null, { respuestaPublica: true })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    expect(r.equipos.map(e => [e.nombre, e.handicap_origen, e.handicap_equipo])).toEqual([['Ross', 'club', 8], ['Lamarca', 'club', 6]])
  })

  // Fable PR1 (2ª vuelta, P1): el motor reparte el hándicap fijado del equipo hoyo a hoyo con el SI. Sin los hoyos de la
  // cancha, par y SI viajarían vacíos y el reparto caería a par 4 con SI = número de hoyo: un neto inventado. Solo si lo
  // único que faltó son los ratings, el neto de equipo (que no los usa) se publica entero.
  it('scramble de club, ronda neto pública: sin los hoyos → solo bruto; si solo faltan los ratings → neto de equipo entero', async () => {
    const { resolverCourseData } = await import('@/golf/core/course-handicap')
    const { LecturaFallidaError } = await import('@/lib/red/lectura-fallida')
    const { datosRondaLibrePublicos } = await import('@/lib/data/tournaments/vista-publica')
    const CLUB = { ...SCRAMBLE, id: 'r-club', course_id: 'c1' }
    const fila = (id: string, h: number) => ({ id, nombre: id, handicap_equipo: h, handicap_equipo_juego: h, handicap_origen: 'club', scores: { 1: 4 }, ronda_id: 'r-club', ronda_equipo_jugadores: [] })
    const sb = (holes: { data: unknown; error?: unknown }) => fakeSupabase({
      rondas_libres: { data: CLUB }, tournament_groups: { data: [] }, course_holes: holes,
      ronda_equipos: { data: [fila('Ross', 8), fila('Lamarca', 6)] },
    })
    const cargar = async (s: ReturnType<typeof sb>) => {
      const r = await cargarRondaLibreEnVivo(s as never, 'ABC123', null, { respuestaPublica: true })
      expect(r.status).toBe('ok')
      if (r.status !== 'ok') throw new Error('sin carga')
      return { motivo: r.netoPublicoSinLeer, pub: datosRondaLibrePublicos(r) }
    }
    const HOYOS = { data: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1, recorrido: null })) }
    const ratingsCaidos = () => vi.mocked(resolverCourseData).mockImplementationOnce(async (...a: unknown[]) => {
      if ((a[6] as { lanzarSiFalla?: boolean } | undefined)?.lanzarSiFalla) throw new LecturaFallidaError('ratings', '42501')
      return null
    })

    for (const holes of [{ data: [] }, { data: null, error: { code: '42501', message: 'permission denied' } }]) {
      const { motivo, pub } = await cargar(sb(holes))
      expect(motivo).toBe('hoyos')
      expect(pub.vista).toMatchObject({ soloBruto: true, modo: 'gross' })
      expect(pub.equipos.map(e => e.handicap_equipo)).toEqual([null, null])
    }
    // Sin hoyos y con los ratings caídos a la vez: gana 'hoyos' (sin SI no hay neto de nadie).
    ratingsCaidos()
    expect((await cargar(sb({ data: [] }))).motivo).toBe('hoyos')

    ratingsCaidos()
    const soloRatings = await cargar(sb(HOYOS))
    expect(soloRatings.motivo).toBe('ratings')
    expect(soloRatings.pub.vista).toMatchObject({ soloBruto: false, sinNeto: false, modo: 'neto' })
    expect(soloRatings.pub.equipos.map(e => [e.nombre, e.handicap_equipo, e.handicap_equipo_juego])).toEqual([['Ross', 8, 8], ['Lamarca', 6, 6]])
  })
})
