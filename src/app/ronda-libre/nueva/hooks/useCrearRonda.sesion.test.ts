// @vitest-environment jsdom
// El token vence con el formulario abierto (armó la ronda en la casa y la crea en el tee del 1).
import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

const red = vi.hoisted(() => ({ getUser: vi.fn(), refreshSession: vi.fn(), showError: vi.fn(), fetch: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({ auth: { refreshSession: red.refreshSession, getUser: red.getUser } }) }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn(async () => {}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: red.showError }) }))

import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { jugadoresDeLaRonda, useCrearRonda, type Args } from './useCrearRonda'

const ARGS: Args = {
  userId: 'u1', courseId: 'c1', cancha: 'C.G. Los Leones', teeGlobal: 'blanco',
  jugadores: jugadoresDeLaRonda({ creador: { nombre: 'Ana', indice: 12.4 }, teeGlobal: 'blanco', rivales: [] }),
  equipos: [], formato: 'stroke_play', modo: 'neto', fecha: '2027-01-02',
  forma: { holes: 18, hoyoInicio: 1, esMultiRecorrido: false }, recorridos: [], llevaElScoreDelGrupo: true,
}
const vencida = () => new Response('{"error":"Debes iniciar sesión"}', { status: 401 })
const creada = () => new Response('{"ok":true,"codigo":"ABCD"}')

beforeEach(() => {
  vi.useFakeTimers()
  for (const f of Object.values(red)) f.mockReset()
  vi.stubGlobal('fetch', red.fetch)
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('useCrearRonda — sesión vencida', () => {
  it('renueva la sesión y envía lo mismo una vez más: la ronda se crea sin que el jugador se entere', async () => {
    red.fetch.mockResolvedValueOnce(vencida()).mockResolvedValueOnce(creada())
    red.refreshSession.mockResolvedValue({ data: { session: {} } })
    const { result } = renderHook(() => useCrearRonda(ARGS))
    await act(() => result.current.crear())
    expect(result.current.creada).toEqual({ codigo: 'ABCD' })
    expect(red.fetch.mock.calls[1]).toEqual(red.fetch.mock.calls[0])
    expect(red.showError).not.toHaveBeenCalled()
  })

  it.each([['no se pudo renovar', null, 1], ['el servidor la sigue rechazando', {}, 2]])('si %s lo dice, y no insiste', async (_, session, envios) => {
    red.fetch.mockImplementation(async () => vencida())
    red.refreshSession.mockResolvedValue({ data: { session } })
    const { result } = renderHook(() => useCrearRonda(ARGS))
    await act(() => result.current.crear())
    expect(red.fetch).toHaveBeenCalledTimes(envios)
    expect(red.showError.mock.calls.map(c => c[0])).toEqual(['Sesión expirada'])
    expect([result.current.creada, result.current.creando]).toEqual([null, false])
  })

  it.each([
    ['sin señal', new AuthRetryableFetchError('Failed to fetch', 0)], ['con Auth caído', new AuthApiError('x', 503, undefined)],
  ])('%s al renovar, no lo saca: avisa y deja reintentar con el mismo formulario', async (_, error) => {
    red.fetch.mockResolvedValueOnce(vencida()).mockResolvedValueOnce(creada())
    red.refreshSession.mockResolvedValue({ data: { session: null }, error })
    const timers = vi.spyOn(globalThis, 'setTimeout')
    const { result } = renderHook(() => useCrearRonda(ARGS))
    await act(() => result.current.crear())
    expect(red.showError.mock.calls).toEqual([['Error al crear la ronda', 'No pudimos contactar el servidor. Revisa tu conexión.']])
    expect(timers.mock.calls.filter(([, ms]) => ms === 2000), 'redirección pendiente').toEqual([])
    expect([result.current.creada, result.current.creando]).toEqual([null, false])
    timers.mockRestore()
    await act(() => result.current.crear())
    expect(result.current.creada).toEqual({ codigo: 'ABCD' })
  })

  it('sin usuario en pantalla y sin señal para preguntar por él, tampoco lo saca', async () => {
    red.getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) })
    const { result } = renderHook(() => useCrearRonda({ ...ARGS, userId: null }))
    await act(() => result.current.crear())
    expect(red.showError.mock.calls.map(c => c[1])).toEqual(['No pudimos contactar el servidor. Revisa tu conexión.'])
  })

  it('otro error no reenvía: podría crear dos', async () => {
    red.fetch.mockResolvedValue(new Response('{"error":"x"}', { status: 500 }))
    const { result } = renderHook(() => useCrearRonda(ARGS))
    await act(() => result.current.crear())
    expect(red.fetch).toHaveBeenCalledTimes(1)
  })
})
