import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useScoreSave } from '@/app/ronda-libre/[codigo]/score/hooks/useScoreSave'
import { addToast } from '@/hooks/useToast'
import { TARJETA_DE_OTRO_ANOTADOR_DETAIL } from '@/lib/data/ronda-libre-cierre'
import { contarHoyosPendientes } from '@/lib/ronda/respaldo-local'

/**
 * El scorer individual (`/score`) ante una tarjeta de torneo con un anotador (migración 20261201100000). La página no
 * abre una ronda `admin_mode`, pero un guardado en vuelo o del desmontaje puede toparse con el cambio:
 *  - centinela `{"anotador_desactivado": true}`: los golpes quedaron como tardíos en el servidor → sincronizados, sin
 *    reintento ni "No puedes anotar";
 *  - P0003 `tarjeta_de_otro_anotador` sin sesión (auth.uid() NULL): es la sesión, no la tarjeta → aviso de iniciar sesión.
 */

const mockRpc = vi.fn()
const mockGetSession = vi.fn()
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({ auth: { getSession: mockGetSession }, rpc: mockRpc }),
}))
vi.mock('@/hooks/useToast', () => ({ addToast: vi.fn() }))

const CENTINELA = { data: { anotador_desactivado: true }, error: null }
const AJENA = { data: null, error: { code: 'P0003', message: 'RONDA_FORBIDDEN', details: TARJETA_DE_OTRO_ANOTADOR_DETAIL } }
const SIN_SESION = { data: { session: null }, error: null }

function montar(extra: { onTarjetaTomada?: () => void } = {}) {
  const scoreSync = {
    guardarLocal: vi.fn(),
    marcarSincronizado: vi.fn(),
    tienePendientes: vi.fn(() => false),
    obtenerLocal: vi.fn(),
    obtenerTimestamp: vi.fn(() => 0),
    syncInProgressRef: { current: false },
  }
  const r = renderHook(() => useScoreSave({ codigo: 'ABC123', isOnline: true, scoreSync, authUserId: 'u1', ...extra }))
  return { ...r, scoreSync }
}

beforeEach(() => {
  vi.useFakeTimers()
  mockRpc.mockReset()
  mockGetSession.mockReset()
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null })
  vi.mocked(addToast).mockClear()
  localStorage.clear()
})
afterEach(() => { vi.useRealTimers() })

describe('useScoreSave — tarjeta de torneo con un anotador', () => {
  it('centinela: se da por entregado (sincronizado), sin reintentos ni "No puedes anotar"', async () => {
    mockRpc.mockResolvedValue(CENTINELA)
    const { result, scoreSync } = montar()
    let r: unknown
    await act(async () => { r = await result.current.guardarAhora('p1', { 1: 4 }) })
    expect(r).toBe('sin_permiso')
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(scoreSync.marcarSincronizado).toHaveBeenCalledWith({ 1: 4 })
    expect(vi.mocked(addToast).mock.calls.map(([t]) => t.title)).toEqual(['Esta tarjeta la anota otro teléfono'])
    expect(result.current.sesionCerrada).toBeNull()
  })

  it('tarjeta ajena sin sesión: aviso de iniciar sesión, no "No puedes anotar"', async () => {
    mockRpc.mockResolvedValue(AJENA)
    mockGetSession.mockResolvedValue(SIN_SESION)
    const { result, scoreSync } = montar()
    await act(async () => { await result.current.guardarAhora('p1', { 1: 4 }) })
    expect(result.current.sesionCerrada?.cta).toBe('Iniciar sesión')
    expect(scoreSync.marcarSincronizado).not.toHaveBeenCalled()
    expect(vi.mocked(addToast).mock.calls.filter(([t]) => t.title === 'No puedes anotar esta tarjeta')).toHaveLength(0)
  })

  // Prod: el organizador toma la tarjeta (cambiar_anotador_de_grupo) con el jugador anotando en /score. Antes salía
  // «No puedes anotar esta tarjeta… inicia sesión con la cuenta del jugador» (falso: ES el jugador), en cada golpe, sin
  // salir de /score, y la tarjeta quedaba pendiente para siempre en el teléfono.
  it('tarjeta tomada con sesión: aviso de otro teléfono, sale al leaderboard una vez y la tarjeta sale de pendientes', async () => {
    mockRpc.mockResolvedValue(AJENA)
    const onTarjetaTomada = vi.fn()
    localStorage.setItem('golfers_score_ABC123_p1', JSON.stringify({ scores: { 1: 4 }, timestamp: Date.now(), sincronizado: false }))
    const { result } = montar({ onTarjetaTomada })
    let r: unknown
    await act(async () => { r = await result.current.saveImmediately('p1', { 1: 4 }) })
    expect(r).toBe('sin_permiso')
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(vi.mocked(addToast).mock.calls.map(([t]) => [t.title, t.message, t.duration])).toEqual([
      ['Esta tarjeta la anota otro teléfono', 'Revisa tu tarjeta y dile a quien anota lo que falte.', 12000],
    ])
    expect(onTarjetaTomada).toHaveBeenCalledTimes(1)
    expect(result.current.sesionCerrada).toBeNull()
    expect(JSON.parse(localStorage.getItem('golfers_score_ABC123_p1') ?? '{}').rechazadaEn).toBeTypeOf('number')

    // Un golpe más (la redirección todavía no se aplicó): no se manda ni repite el aviso.
    await act(async () => { await result.current.saveScores('p1', { 1: 4, 2: 5 }); vi.advanceTimersByTime(600) })
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(addToast).toHaveBeenCalledTimes(1)
    expect(onTarjetaTomada).toHaveBeenCalledTimes(1)
  })

  // Siguiente en el 7 manda T1; con mala señal la respuesta tarda y el jugador toca «+» en el 8 (T2, respaldo más
  // nuevo). Al llegar el rechazo de T1, si sólo se marcaba la tarjeta enviada, T2 quedaba pendiente: banner
  // «Sincronizando N hoyos…» pegado en toda la app y /score ya no abre la ronda para limpiarlo.
  it('tarjeta tomada con un golpe más esperando: el respaldo más nuevo también sale de pendientes', async () => {
    let responder: (v: unknown) => void = () => {}
    mockRpc.mockImplementation(() => new Promise(res => { responder = res }))
    const { result, scoreSync } = montar({ onTarjetaTomada: vi.fn() })
    scoreSync.guardarLocal.mockImplementation((scores: Record<number, number>) => {
      localStorage.setItem('golfers_score_ABC123_p1', JSON.stringify({ codigoRonda: 'ABC123', jugadorId: 'p1', scores, timestamp: Date.now(), sincronizado: false }))
    })
    const T1 = { 1: 4, 2: 5, 3: 4, 4: 3, 5: 4, 6: 5, 7: 4 }
    scoreSync.guardarLocal(T1)
    let enVuelo: Promise<unknown> = Promise.resolve()
    act(() => { enVuelo = result.current.saveImmediately('p1', T1) })
    await act(async () => { await result.current.saveScores('p1', { ...T1, 8: 5 }) })
    expect(contarHoyosPendientes()).toBe(8)
    await act(async () => { responder(AJENA); await enVuelo })
    expect(JSON.parse(localStorage.getItem('golfers_score_ABC123_p1') ?? '{}').rechazadaEn).toBeTypeOf('number')
    expect(contarHoyosPendientes()).toBe(0)
    await act(async () => { vi.advanceTimersByTime(600) })
    expect(mockRpc).toHaveBeenCalledTimes(1)
  })

  it('P0003 sin DETAIL (cuenta equivocada, ronda libre) sigue siendo «No puedes anotar esta tarjeta» y no sale', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'P0003', message: 'RONDA_FORBIDDEN', details: null } })
    const onTarjetaTomada = vi.fn()
    const { result } = montar({ onTarjetaTomada })
    await act(async () => { await result.current.saveImmediately('p1', { 1: 4 }) })
    expect(vi.mocked(addToast).mock.calls.map(([t]) => t.title)).toEqual(['No puedes anotar esta tarjeta'])
    expect(onTarjetaTomada).not.toHaveBeenCalled()
  })
})
