import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Chainable builder that resolves when awaited (then/catch)
const makeChainable = (resolved: unknown = { error: null }): unknown => {
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (prop === 'then') return (resolve: (v: unknown) => void) => resolve(resolved)
      if (prop === 'catch') return () => makeChainable(resolved)
      return () => makeChainable(resolved)
    },
  }
  return new Proxy({}, handler)
}

vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    from: () => ({
      update: () => makeChainable({ error: null }),
      insert: () => makeChainable({ data: { id: 'h1' }, error: null }),
      delete: () => makeChainable({ error: null }),
      select: () => makeChainable({ data: null, count: 0, error: null }),
    }),
    rpc: () => Promise.resolve({}),
  }),
}))
vi.mock('@/lib/ronda/score-storage', async (importOriginal) => ({
  // La limpieza es la real (envuelta para espiarla): las aserciones miran el localStorage.
  limpiarCopiaLocalDeRonda: vi.fn((await importOriginal<typeof import('@/lib/ronda/score-storage')>()).limpiarCopiaLocalDeRonda), clearScores: vi.fn(), saveScores: vi.fn() }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/push-notifications', () => ({
  getNotifPrefs: vi.fn(() => ({ partidas_terminadas: false })),
}))
vi.mock('@/lib/round-notifications', () => ({
  triggerRoundUpdatePush: vi.fn(),
}))
vi.mock('@/lib/indice-golfers', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/indice-golfers')>()
  return {
    ...real,
    calcularDiferencial: vi.fn(() => 10),
    calcularNivel: vi.fn(() => ({ nivel: 'Intermedio' })),
  }
})
vi.mock('@/hooks/useToast', () => ({ addToast: vi.fn() }))
vi.mock('@/lib/ronda/helpers', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ronda/helpers')>()
  return {
    ...real,
    haptic: vi.fn(),
  }
})

const baseOpts = () => ({
  playerHcp: {} as Record<string, number>,
  ronda: {
    id: 'r1', codigo: 'ABC123', course_name: 'Los Leones', course_id: 'c1',
    holes: 9, estado: 'en_curso', tees: 'azul', fecha: '2026-05-14',
    formato_juego: 'stroke_play' as const, modo_juego: 'gross' as const,
    hoyo_inicio: 1, admin_mode: false, recorridos: null,
    ronda_libre_jugadores: [{ id: 'p1', nombre: 'Juanjo', user_id: 'u1', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 }, handicap: 11.1, tees: 'azul' }],
  } as never,
  activeJugadorId: 'p1',
  scores: { p1: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } },
  parMap: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 },
  holeDataMap: {},
  codigo: 'ABC123',
  authUserId: 'u1' as string | null,
  guardarAhora: vi.fn(async () => 'guardado' as const),
  marcarFinalizando: vi.fn(),
  setScores: vi.fn(),
  setSaveStatus: vi.fn(),
  setHasUnsaved: vi.fn(),
  setHistoricalRoundId: vi.fn(),
})

// Cerebro v2 wiring — interceptamos fetch para verificar que el coach recibe la senal de aprendizaje.
const mockFetch = vi.fn(() => Promise.resolve({ ok: true } as Response))
globalThis.fetch = mockFetch as unknown as typeof fetch

const guardarTarjetaEnHistorial = vi.fn()
// Lo que devuelve el guardado real: la tarjeta canónica (el modal final la usa).
const TARJETA = { scores: [4, 4, 4, 4, 4, 4, 4, 4, 4], parPerHole: null, totalGross: 36, holesPlayed: 9, hoyos: [1, 2, 3, 4, 5, 6, 7, 8, 9] }
const fetchRondaParaCierre = vi.fn()
const recalcularIndice = vi.fn(async () => true)
const fetchIndice = vi.fn(async () => null as IndicesDelJugador | null)
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
const confirmarRondaBorrada = vi.fn(async (..._a: unknown[]) => 'ronda_borrada' as string)
vi.mock('@/lib/data/ronda-libre-estado', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/ronda-libre-estado')>()),
  confirmarRondaBorrada: (...a: unknown[]) => confirmarRondaBorrada(...a),
}))
const finalizarRondaLibre = vi.fn(async () => ({ error: null }))
vi.mock('@/lib/data/ronda-libre-finalizar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/ronda-libre-finalizar')>()),
  guardarTarjetaEnHistorial: (...a: unknown[]) => guardarTarjetaEnHistorial(...a),
  fetchRondaParaCierre: (...a: unknown[]) => fetchRondaParaCierre(...a),
  recalcularIndiceGolfers: () => recalcularIndice(),
  fetchIndicesDeUsuario: () => fetchIndice(),
}))
vi.mock('@/lib/data/ronda-libre-scores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/ronda-libre-scores')>()),
  finalizarRondaLibre: (...a: unknown[]) => finalizarRondaLibre(...(a as [])),
}))

import { useFinalizeRonda } from '@/app/ronda-libre/[codigo]/score/hooks/useFinalizeRonda'
import { addToast } from '@/hooks/useToast'
import { limpiarCopiaLocalDeRonda } from '@/lib/ronda/score-storage'
import { PLAZO_GUARDAR_TARJETA_MS } from '@/lib/data/ronda-libre-finalizar'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import type { IndicesDelJugador } from '@/lib/ronda/aviso-indices-ronda'
import { contarHoyosPendientes, leerRespaldoPendiente } from '@/lib/ronda/respaldo-local'

async function finalizar(opts: Parameters<typeof useFinalizeRonda>[0] = baseOpts()) {
  const { result } = renderHook(() => useFinalizeRonda(opts))
  await act(async () => { await result.current.finalizeRound() })
  await act(async () => { await result.current.finalizeRound() })
  return result
}

describe('useFinalizeRonda — fallas al guardar y al cerrar (review Opus, 01-oct-2026)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetchRondaParaCierre.mockResolvedValue({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } }] })
  })

  it('si el historial no se guarda: NO dice "Ronda guardada", NO cierra la ronda y deja reintentar', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: '42501' }, tarjeta: TARJETA })
    const result = await finalizar()
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('No pudimos guardar la ronda en tu historial')
    expect(titulos).not.toContain('Ronda guardada')
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(false)
  })

  it('la descartaron mientras se guardaba (P0001): «Esta ronda ya no existe», sale y no ofrece reintentar', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: 'P0001', message: 'RONDA_NOT_FOUND' }, tarjeta: TARJETA })
    const onDiscardSuccess = vi.fn()
    const result = await finalizar({ ...baseOpts(), onDiscardSuccess })
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('Esta ronda ya no existe')
    expect(titulos).not.toContain('No pudimos guardar la ronda en tu historial')
    expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'finalize-ronda.historial' }))
    expect(onDiscardSuccess).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(false)
    expect(limpiarCopiaLocalDeRonda).toHaveBeenCalled()
  })

  it.each([['ronda_viva'], ['ronda_cerrada']])('P0001 con la ronda %s (lo sacaron de la ronda): «Ya no estás en esta ronda», sin invitar a finalizar; no limpia lo local ni sale', async (veredicto) => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: 'P0001', message: 'RONDA_NOT_FOUND' }, tarjeta: TARJETA })
    confirmarRondaBorrada.mockResolvedValueOnce(veredicto)
    const onDiscardSuccess = vi.fn()
    const result = await finalizar({ ...baseOpts(), onDiscardSuccess })
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('Ya no estás en esta ronda')
    expect(vi.mocked(addToast)).toHaveBeenCalledWith(expect.objectContaining({ message: 'Habla con quien organiza. Tus golpes siguen en este teléfono.' }))
    expect(titulos).not.toContain('No pudimos guardar la ronda en tu historial')
    expect(titulos).not.toContain('Esta ronda ya no existe')
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ code: 'P0001' }), expect.objectContaining({ context: 'finalize-ronda.historial' }))
    expect(onDiscardSuccess).not.toHaveBeenCalled()
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(false)
  })

  it('P0001 sin señal para confirmar: aviso sin servidor; no limpia lo local ni sale', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: 'P0001', message: 'RONDA_NOT_FOUND' }, tarjeta: TARJETA })
    confirmarRondaBorrada.mockResolvedValueOnce('sin_senal')
    const onDiscardSuccess = vi.fn()
    const result = await finalizar({ ...baseOpts(), onDiscardSuccess })
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('No se pudo finalizar todavía')
    expect(titulos).not.toContain('Esta ronda ya no existe')
    expect(onDiscardSuccess).not.toHaveBeenCalled()
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(false)
  })

  it('tarjeta ya guardada (duplicada): se registra para auditar y la ronda cierra igual', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'duplicada', tarjeta: TARJETA })
    const result = await finalizar()
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'finalize-ronda.historial.duplicada', level: 'info' }))
    expect(recalcularIndice).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(result.current.roundDone).toBe(true)
  })

  it('el aviso muestra los dos índices: el Golfers+ que movió la ronda y el de la Federación al lado', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
    fetchIndice.mockResolvedValueOnce({ federacion: 18, golfers: 17.4 }).mockResolvedValueOnce({ federacion: 18, golfers: 17.2 })
    await finalizar()
    expect(addToast).toHaveBeenCalledWith({ type: 'success', title: 'Bajaste tu índice Golfers+ a 17.2', message: 'Venías de 17.4 · Federación 18.0' })
  })

  it('si el recálculo del índice no responde: vence el plazo y la ronda cierra igual', async () => {
    vi.useFakeTimers()
    try {
      guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
      recalcularIndice.mockImplementationOnce(() => new Promise<boolean>(() => {}))
      const opts = baseOpts()
      const { result } = renderHook(() => useFinalizeRonda(opts))
      await act(async () => { await result.current.finalizeRound() })
      await act(async () => {
        const fin = result.current.finalizeRound()
        await vi.advanceTimersByTimeAsync(PLAZO_GUARDAR_TARJETA_MS + 2 * PLAZO_CARGA_SCORER_MS + 100)
        await fin
      })
      expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
      expect(result.current.roundDone).toBe(true)
      expect(vi.mocked(addToast).mock.calls.map(c => (c[0] as { message?: string }).message)).toContain('Tu índice Golfers+ se actualizará pronto')
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([['antes', 0], ['después', 1]])('si leer el índice %s del recálculo no responde: la ronda cierra igual', async (_cuando, respondidas) => {
    vi.useFakeTimers()
    try {
      guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
      for (let i = 0; i < respondidas; i++) fetchIndice.mockResolvedValueOnce({ federacion: 18, golfers: 10 })
      fetchIndice.mockImplementationOnce(() => new Promise<IndicesDelJugador | null>(() => {}))
      const opts = baseOpts()
      const { result } = renderHook(() => useFinalizeRonda(opts))
      await act(async () => { await result.current.finalizeRound() })
      await act(async () => {
        const fin = result.current.finalizeRound()
        await vi.advanceTimersByTimeAsync(PLAZO_GUARDAR_TARJETA_MS + 2 * PLAZO_CARGA_SCORER_MS + 100)
        await fin
      })
      expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
      expect(result.current.roundDone).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('si la lectura para cerrar falla (null): NO cierra la ronda para todos', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
    // La primera lectura (tarjetas frescas) responde; la del cierre falla.
    fetchRondaParaCierre
      .mockResolvedValueOnce({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } }] })
      .mockResolvedValueOnce(null)
    await finalizar()
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it.each([
    ['tarjeta_de_otro_anotador', 'No se finalizó'],
    ['sin sesión', 'Inicia sesión para finalizar'],
  ])('tarjeta de torneo: el cierre rechazado con "%s" avisa y no muestra el modal final', async (details, titulo) => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
    finalizarRondaLibre.mockResolvedValueOnce({ error: { code: 'P0003', details } } as never)
    const result = await finalizar()
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(result.current.roundDone).toBe(false)
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain(titulo)
  })

  it('con todas las tarjetas completas sí cierra', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
    await finalizar()
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('tarjeta de OTRA cuenta (el organizador anota por un jugador): no intenta el historial, avisa y cierra', async () => {
    // Antes del fix: insert → RLS 42501 en cada intento → la ronda no se podía cerrar nunca.
    const opts = baseOpts()
    const ronda = opts.ronda as unknown as { ronda_libre_jugadores: Array<Record<string, unknown>> }
    ronda.ronda_libre_jugadores[0] = { ...ronda.ronda_libre_jugadores[0], user_id: 'u2', nombre: 'Diego' }
    await finalizar(opts)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('Diego puede guardar esta tarjeta en su historial desde su cuenta')
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('tarjeta de un invitado: no entra al historial de quien anota', async () => {
    const opts = baseOpts()
    const ronda = opts.ronda as unknown as { ronda_libre_jugadores: Array<Record<string, unknown>> }
    ronda.ronda_libre_jugadores[0] = { ...ronda.ronda_libre_jugadores[0], user_id: null }
    await finalizar(opts)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
  })

  it.each([['en_curso'], ['finalizada']])('torneo que no afecta estadísticas (`no_cuenta`, ronda %s): la ronda termina, sin «guardada», sin índice ni coach', async (estado) => {
    fetchRondaParaCierre.mockResolvedValue({ estado, jugadores: [{ id: 'p1', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } }] })
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'no_cuenta', tarjeta: TARJETA })
    const opts = baseOpts()
    const result = await finalizar(opts)
    expect(vi.mocked(addToast)).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
    expect(recalcularIndice).not.toHaveBeenCalled()
    expect(fetchIndice).not.toHaveBeenCalled()
    expect(opts.setHistoricalRoundId).not.toHaveBeenCalled()
    expect(mockFetch).not.toHaveBeenCalledWith('/api/coach/plan-outcome', expect.anything())
    expect(result.current.roundDone).toBe(true)
  })

  it('ronda ya cerrada por el otro (el ganador del match cerró primero): igual guarda MI tarjeta, sin reescribir golpes ni cerrar', async () => {
    fetchRondaParaCierre.mockResolvedValue({ estado: 'finalizada', jugadores: [{ id: 'p1', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } }] })
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
    const opts = baseOpts()
    const result = await finalizar(opts)
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(opts.guardarAhora).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(true)
  })
})

describe('useFinalizeRonda — match play decidido antes del último hoyo', () => {
  // Ana gana 1 y 2 en una ronda de 3 hoyos → 2&1: el hoyo 3 no se juega.
  const PAR3: Record<number, number> = { 1: 4, 2: 4, 3: 4 }
  const holeDataMap = Object.fromEntries([1, 2, 3].map(n => [n, { numero: n, par: 4, stroke_index: n, yardaje: null }]))
  const ronda = {
    id: 'r1', codigo: 'ABC123', course_name: 'Los Leones', course_id: 'c1',
    holes: 3, estado: 'en_curso', tees: 'azul', fecha: '2026-10-03',
    formato_juego: 'match_play' as const, modo_juego: 'gross' as const,
    hoyo_inicio: 1, admin_mode: false, recorridos: null,
    ronda_libre_jugadores: [
      { id: 'p1', nombre: 'Ana', user_id: 'u1', scores: { 1: 3, 2: 3 }, handicap: 0, tees: 'azul' },
      { id: 'p2', nombre: 'Beto', user_id: 'u2', scores: { 1: 4, 2: 4 }, handicap: 0, tees: 'azul' },
    ],
  }
  const scores = { p1: { 1: 3, 2: 3 }, p2: { 1: 4, 2: 4 } }
  const opts = () => ({
    ...baseOpts(),
    ronda: ronda as never,
    scores,
    parMap: PAR3,
    holeDataMap,
    playerHcp: { p1: 0, p2: 0 },
  })

  beforeEach(() => {
    vi.clearAllMocks()
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: { ...TARJETA, scores: [3, 3, 4], hoyos: [1, 2, 3], totalGross: 10 } })
    fetchRondaParaCierre.mockResolvedValue({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { 1: 3, 2: 3 } }, { id: 'p2', scores: { 1: 4, 2: 4 } }] })
  })

  it('la pantalla final recibe la tarjeta guardada, con el hoyo 3 estimado', async () => {
    const result = await finalizar(opts())
    expect(result.current.finalScore).toMatchObject({ gross: 10, golpes: { 1: 3, 2: 3, 3: 4 } })
  })

  it.each(['en_curso', 'finalizada'])('dos celulares (%s): la pantalla final toma la tarjeta del rival de la base, no la vieja del teléfono', async (estado) => {
    fetchRondaParaCierre.mockResolvedValue({ estado, jugadores: [{ id: 'p1', scores: { 1: 3, 2: 3 } }, { id: 'p2', scores: { 1: 4, 2: 4 } }] })
    const o = { ...opts(), scores: { p1: { 1: 3, 2: 3 }, p2: {} } }
    let tarjetas: Record<string, Record<number, number>> = o.scores
    o.setScores = vi.fn((f: unknown) => { tarjetas = (f as (p: typeof tarjetas) => typeof tarjetas)(tarjetas) })
    const result = await finalizar(o)
    expect(result.current.roundDone).toBe(true)
    expect(tarjetas.p2).toEqual({ 1: 4, 2: 4 })
    expect(tarjetas.p1).toMatchObject({ 1: 3, 2: 3 })
  })

  it.each([
    ['cerrada: manda la base', 'finalizada', { 1: 4, 2: 4 }],
    ['abierta: lo sin subir va encima, hoyo por hoyo', 'en_curso', { 1: 5, 2: 4 }],
  ])('rival con un hoyo sin subir en este teléfono, ronda %s', async (_, estado, esperado) => {
    localStorage.setItem('golfers_score_ABC123_p2', JSON.stringify({ scores: { 1: 5 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC123', jugadorId: 'p2' }))
    // p3 sin hoyos: la ronda en curso no se cierra con esta tarjeta.
    const jugadores = [{ id: 'p1', scores: { 1: 3, 2: 3 } }, { id: 'p2', scores: { 1: 4, 2: 4 } }, { id: 'p3', scores: {} }]
    fetchRondaParaCierre.mockResolvedValue({ estado, jugadores })
    const o = { ...opts(), scores: { p1: { 1: 3, 2: 3 }, p2: { 1: 5 } } }
    let tarjetas: Record<string, Record<number, number>> = o.scores
    o.setScores = vi.fn((f: unknown) => { tarjetas = (f as (p: typeof tarjetas) => typeof tarjetas)(tarjetas) })
    const result = await finalizar(o)
    expect(result.current.cierreConfirmado).toBe(estado === 'finalizada')
    expect(tarjetas.p2).toEqual(esperado)
    expect(leerRespaldoPendiente('ABC123', 'p2')).toEqual({ 1: 5 })
    localStorage.clear()
  })

  it.each([
    ['la cierra este teléfono', 'en_curso', null],
    ['la cerró otro justo antes (P0002)', 'en_curso', { code: 'P0002' }],
    ['la cerró otro entre las dos lecturas', 'finalizada', null],
  ])('rival con un hoyo sin subir y el cierre normal: %s, manda la base', async (_, segunda, error) => {
    localStorage.setItem('golfers_score_ABC123_p2', JSON.stringify({ scores: { 1: 5 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC123', jugadorId: 'p2' }))
    const jugadores = [{ id: 'p1', scores: { 1: 3, 2: 3 } }, { id: 'p2', scores: { 1: 4, 2: 4 } }]
    fetchRondaParaCierre.mockResolvedValueOnce({ estado: 'en_curso', jugadores }).mockResolvedValue({ estado: segunda, jugadores })
    finalizarRondaLibre.mockResolvedValueOnce({ error } as never)
    const o = { ...opts(), scores: { p1: { 1: 3, 2: 3 }, p2: { 1: 5 } } }
    let tarjetas: Record<string, Record<number, number>> = o.scores
    o.setScores = vi.fn((f: unknown) => { tarjetas = (f as (p: typeof tarjetas) => typeof tarjetas)(tarjetas) })
    const result = await finalizar(o)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(segunda === 'finalizada' ? 0 : 1)
    expect(result.current.cierreConfirmado).toBe(true)
    expect(tarjetas.p2).toEqual({ 1: 4, 2: 4 })
    finalizarRondaLibre.mockReset().mockResolvedValue({ error: null })
    localStorage.clear()
  })

  it('no inventa par en el hoyo que el match no jugó', async () => {
    const o = opts()
    await finalizar(o)
    const [, guardados] = vi.mocked(o.guardarAhora).mock.calls[0] as unknown as [string, Record<number, number>]
    expect(guardados).toEqual({ 1: 3, 2: 3 })
    const [, input] = guardarTarjetaEnHistorial.mock.calls[0] as [unknown, { scores: Record<number, number> }]
    expect(input.scores).toEqual({ 1: 3, 2: 3 })
  })

  it('cierra la ronda para todos aunque el hoyo 3 esté vacío (el match no lo exige)', async () => {
    await finalizar(opts())
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('sin match (stroke play) un hoyo vacío SÍ impide cerrar para todos', async () => {
    const o = { ...opts(), ronda: { ...ronda, formato_juego: 'stroke_play' } as never }
    fetchRondaParaCierre.mockResolvedValue({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { 1: 3, 2: 3, 3: 4 } }, { id: 'p2', scores: { 1: 4, 2: 4 } }] })
    await finalizar(o)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('la tarjeta local del rival está atrasada: el match sale de la BASE y no se inventa par en el hoyo no jugado', async () => {
    // El scorer individual no refresca la tarjeta del rival: localmente Beto no tiene
    // golpes, pero en la base ya anotó 1 y 2 → el match está decidido 2&1.
    const o = { ...opts(), scores: { p1: { 1: 3, 2: 3 }, p2: {} } }
    await finalizar(o)
    const [, guardados] = vi.mocked(o.guardarAhora).mock.calls[0] as unknown as [string, Record<number, number>]
    expect(guardados).toEqual({ 1: 3, 2: 3 })
    const [, input] = guardarTarjetaEnHistorial.mock.calls[0] as [unknown, { scoresPorJugador: Record<string, unknown> }]
    expect(input.scoresPorJugador.p2).toEqual({ 1: 4, 2: 4 })
  })

  it('sin señal para leer la ronda: no toca nada (ni golpes locales, ni base, ni historial) y avisa para reintentar', async () => {
    const o = { ...opts(), scores: { p1: { 1: 3, 2: 3 }, p2: {} } }
    fetchRondaParaCierre.mockResolvedValue(null)
    const result = await finalizar(o)
    expect(o.setScores).not.toHaveBeenCalled()
    expect(o.guardarAhora).not.toHaveBeenCalled()
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(false)
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('Sin conexión')
  })

  it('el ganador cerró mientras yo guardaba (P0002): el historial usa el match FINAL y no inventa par en el hoyo no jugado', async () => {
    // Primera lectura: el rival todavía sin el hoyo 2 → el match "no está decidido".
    // Llega su hoyo 2, cierra la ronda; mi guardado recibe P0002 y se relee todo.
    fetchRondaParaCierre
      .mockResolvedValueOnce({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { 1: 3, 2: 3 } }, { id: 'p2', scores: { 1: 4 } }] })
      .mockResolvedValueOnce({ estado: 'finalizada', jugadores: [{ id: 'p1', scores: { 1: 3, 2: 3 } }, { id: 'p2', scores: { 1: 4, 2: 4 } }] })
    const o = { ...opts(), guardarAhora: vi.fn(async () => 'finalizada' as const) }
    await finalizar(o)
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    const [, input] = guardarTarjetaEnHistorial.mock.calls[0] as [unknown, { scores: Record<number, number>; scoresPorJugador: Record<string, unknown> }]
    expect(input.scores).toEqual({ 1: 3, 2: 3 })
    expect(input.scoresPorJugador.p2).toEqual({ 1: 4, 2: 4 })
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    // El par que rellenó la primera pasada no queda en el teléfono.
    type Tarjetas = Record<string, unknown>
    const enPantalla = o.setScores.mock.calls.reduce<Tarjetas>((prev, [f]) => (f as (p: Tarjetas) => Tarjetas)(prev), o.scores)
    expect(enPantalla).toEqual({ p1: { 1: 3, 2: 3 }, p2: { 1: 4, 2: 4 } })
  })

  it('la base sigue mostrando la ronda abierta tras el P0002: relee UNA sola vez, avisa y no cierra', async () => {
    fetchRondaParaCierre.mockResolvedValue({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { 1: 3, 2: 3 } }, { id: 'p2', scores: { 1: 4 } }] })
    const o = { ...opts(), guardarAhora: vi.fn(async () => 'finalizada' as const) }
    const result = await finalizar(o)
    expect(o.guardarAhora).toHaveBeenCalledTimes(2)
    expect(fetchRondaParaCierre).toHaveBeenCalledTimes(2)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('No se pudo finalizar todavía')
    expect(result.current.finalizando).toBe(false)
    expect(result.current.roundDone).toBe(false)
  })

  it('sin señal (lectura null): el respaldo sin sincronizar queda intacto', async () => {
    localStorage.setItem('golfers_score_ABC123_p1', JSON.stringify({ scores: { 1: 4 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC123', jugadorId: 'p1' }))
    fetchRondaParaCierre.mockResolvedValue(null)
    await finalizar()
    expect(localStorage.getItem('golfers_score_ABC123_p1')).not.toBeNull()
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    localStorage.clear()
  })

  it('ronda descartada por su creador: dice que ya no existe (no "Sin conexión"), limpia lo local y sale', async () => {
    const onDiscardSuccess = vi.fn()
    const o = { ...opts(), onDiscardSuccess }
    localStorage.setItem('golfers_score_ABC123_p1', JSON.stringify({ scores: { 1: 4 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC123', jugadorId: 'p1' }))
    fetchRondaParaCierre.mockResolvedValue({ estado: 'no_existe', jugadores: [] })
    await finalizar(o)
    expect(o.guardarAhora).not.toHaveBeenCalled()
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('Esta ronda ya no existe')
    expect(titulos).not.toContain('Sin conexión')
    expect(limpiarCopiaLocalDeRonda).toHaveBeenCalledWith('ABC123')
    expect(onDiscardSuccess).toHaveBeenCalledTimes(1)
    // El respaldo también: si no, el banner "Sincronizando…" queda en toda la app.
    expect(localStorage.getItem('golfers_score_ABC123_p1')).toBeNull()
  })
})

describe('useFinalizeRonda — el último hoyo llega a la base antes de cerrar (pendiente hunter 16-oct)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
    fetchRondaParaCierre.mockResolvedValue({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } }] })
  })

  it('espera la respuesta del guardado: ni historial ni cierre mientras la tarjeta está en vuelo', async () => {
    let responder!: (r: 'guardado') => void
    const o = { ...baseOpts(), guardarAhora: vi.fn(() => new Promise<'guardado'>(r => { responder = r })) }
    const { result } = renderHook(() => useFinalizeRonda(o))
    await act(async () => { await result.current.finalizeRound() })
    let enCurso!: Promise<void>
    await act(async () => { enCurso = result.current.finalizeRound(); await Promise.resolve() })
    expect(o.guardarAhora).toHaveBeenCalledTimes(1)
    expect(result.current.finalizando).toBe(true)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    await act(async () => { responder('guardado'); await enCurso })
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(result.current.finalizando).toBe(false)
    expect(result.current.roundDone).toBe(true)
  })

  it('sin servidor al guardar: avisa para reintentar y no guarda historial ni cierra', async () => {
    const o = { ...baseOpts(), guardarAhora: vi.fn(async () => 'sin_conexion' as const) }
    const result = await finalizar(o)
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('No se pudo finalizar todavía')
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(false)
    expect(result.current.finalizando).toBe(false)
  })

  it('marca Finalizar en curso antes de leer la ronda y lo desmarca al terminar, aunque falle', async () => {
    const o = { ...baseOpts(), guardarAhora: vi.fn(async () => 'sin_conexion' as const) }
    await finalizar(o)
    expect(vi.mocked(o.marcarFinalizando).mock.calls).toEqual([[true], [false]])
    expect(vi.mocked(o.marcarFinalizando).mock.invocationCallOrder[0]).toBeLessThan(fetchRondaParaCierre.mock.invocationCallOrder[0])
  })

  it('la cerró otro entre la lectura y el guardado (P0002, el ganador del match): relee, MI tarjeta igual va al historial, sin volver a cerrar', async () => {
    fetchRondaParaCierre
      .mockResolvedValueOnce({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: {} }] })
      .mockResolvedValueOnce({ estado: 'finalizada', jugadores: [{ id: 'p1', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } }] })
    const o = { ...baseOpts(), guardarAhora: vi.fn(async () => 'finalizada' as const) }
    const result = await finalizar(o)
    expect(fetchRondaParaCierre).toHaveBeenCalledTimes(2)
    expect(o.guardarAhora).toHaveBeenCalledTimes(1)
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(true)
    const titulos = vi.mocked(addToast).mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titulos).toContain('Esta ronda ya fue finalizada')
  })

  it('sin permiso sobre la tarjeta: se detiene (el guardado ya avisó), sin historial ni cierre a su nombre', async () => {
    const o = { ...baseOpts(), guardarAhora: vi.fn(async () => 'sin_permiso' as const) }
    const result = await finalizar(o)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.roundDone).toBe(false)
    expect(result.current.finalizando).toBe(false)
  })
})

// PR #763, vuelta 5: un respaldo que no subió en una ronda que ya está cerrada sale del banner
// "Sincronizando N hoyos…" (que si no queda en toda la app) pero se GUARDA en el teléfono: la
// ronda se puede reabrir y entonces sube. Los tres caminos donde Finalizar se entera del cierre.
describe('useFinalizeRonda — respaldo sin subir con la ronda cerrada', () => {
  const RESPALDO = 'golfers_score_ABC123_p1'
  const respaldoSinSubir = () => localStorage.setItem(RESPALDO, JSON.stringify({ scores: { 9: 5 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC123', jugadorId: 'p1' }))
  const COMPLETA = { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 }
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    respaldoSinSubir()
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: TARJETA })
    fetchRondaParaCierre.mockResolvedValue({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: COMPLETA }] })
  })
  const fueraDelBannerYGuardado = () => {
    expect(contarHoyosPendientes()).toBe(0)
    expect(leerRespaldoPendiente('ABC123', 'p1')).toEqual({ 9: 5 })
  }

  it('la encuentra cerrada al leerla (la cerró el ganador del match)', async () => {
    fetchRondaParaCierre.mockResolvedValue({ estado: 'finalizada', jugadores: [{ id: 'p1', scores: COMPLETA }] })
    await finalizar()
    fueraDelBannerYGuardado()
  })

  it('se cierra mientras guardo (P0002) y la relectura la confirma cerrada', async () => {
    fetchRondaParaCierre
      .mockResolvedValueOnce({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: COMPLETA }] })
      .mockResolvedValueOnce({ estado: 'finalizada', jugadores: [{ id: 'p1', scores: COMPLETA }] })
    await finalizar({ ...baseOpts(), guardarAhora: vi.fn(async () => 'finalizada' as const) })
    fueraDelBannerYGuardado()
  })

  it('mi tarjeta subió bien y la lectura del cierre ya la ve cerrada (sin P0002 de por medio)', async () => {
    fetchRondaParaCierre
      .mockResolvedValueOnce({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: COMPLETA }] })
      .mockResolvedValueOnce({ estado: 'finalizada', jugadores: [{ id: 'p1', scores: COMPLETA }] })
    await finalizar()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    fueraDelBannerYGuardado()
  })

  it('el cierre responde P0002 (otro la cerró entre medio)', async () => {
    finalizarRondaLibre.mockResolvedValueOnce({ error: { code: 'P0002' } } as never)
    await finalizar()
    fueraDelBannerYGuardado()
  })

  it('inverso: el cierre sin respuesta deja el respaldo en el banner (sigue pendiente de subir)', async () => {
    finalizarRondaLibre.mockResolvedValueOnce({ error: { code: '' } } as never)
    await finalizar()
    expect(contarHoyosPendientes()).toBe(1)
  })
})

