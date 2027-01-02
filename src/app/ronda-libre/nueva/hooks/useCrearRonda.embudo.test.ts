// @vitest-environment jsdom
// `ronda_creada` lleva la visita del embudo además de lo que siempre mandó.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const m = vi.hoisted(() => ({ trackEvent: vi.fn(), createClient: vi.fn(), captureError: vi.fn(), showError: vi.fn() }))
vi.mock('@/lib/analytics', () => ({ trackEvent: m.trackEvent }))
vi.mock('@/lib/supabase', () => ({ createClient: m.createClient }))
vi.mock('@/lib/error-tracking', () => ({ captureError: m.captureError }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: m.showError }) }))

import { jugadoresDeLaRonda, useCrearRonda, type Args } from './useCrearRonda'

const args = (over: Partial<Args> = {}): Args => ({
  userId: 'u1', courseId: 'c1', cancha: 'C.G. Los Leones', teeGlobal: 'blanco',
  jugadores: jugadoresDeLaRonda({ creador: { nombre: 'Ana', indice: 12.4 }, teeGlobal: 'blanco', rivales: [] }),
  equipos: [], formato: 'stroke_play', modo: 'gross', fecha: '2027-01-01',
  forma: { holes: 18, hoyoInicio: 1, esMultiRecorrido: false }, recorridos: [], llevaElScoreDelGrupo: false,
  ...over,
})

beforeEach(() => {
  m.trackEvent.mockReset().mockResolvedValue(undefined)
  m.createClient.mockReset().mockReturnValue({})
  m.captureError.mockReset()
  m.showError.mockReset()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, codigo: 'ABC123' }) })))
})
afterEach(() => vi.unstubAllGlobals())

describe('ronda_creada y el embudo', () => {
  it('suma visita_id y segundos sin perder nada de lo de antes', async () => {
    const datosDelEmbudo = () => ({ visita_id: 'v1', segundos_desde_abrir: 42 })
    const { result } = renderHook(() => useCrearRonda(args({ datosDelEmbudo })))
    await act(() => result.current.crear())
    expect(m.trackEvent).toHaveBeenCalledTimes(1)
    expect(m.trackEvent.mock.calls[0].slice(1)).toEqual(['u1', 'ronda_creada', {
      codigo: 'ABC123', cancha: 'C.G. Los Leones', holes: 18, visita_id: 'v1', segundos_desde_abrir: 42,
    }])
    expect(result.current.creada).toEqual({ codigo: 'ABC123' })
  })

  // En cancha la señal se cae justo después de crear: la ronda ya existe y la medición no puede tener al jugador
  // mirando «Creando…» (recarga, crea de nuevo y queda una ronda duplicada).
  const laRondaQuedaCreada = async () => {
    const { result } = renderHook(() => useCrearRonda(args()))
    await act(() => result.current.crear())
    expect(result.current.creada).toEqual({ codigo: 'ABC123' })
    expect(result.current.creando).toBe(false)
    expect(m.showError).not.toHaveBeenCalled()
  }

  it('la medición que nunca vuelve no frena la ronda creada', async () => {
    m.trackEvent.mockReturnValue(new Promise(() => {}))
    await laRondaQuedaCreada()
  })

  it('la medición que revienta no muestra error: la ronda ya está creada', async () => {
    m.trackEvent.mockImplementation(() => { throw new Error('sin red') })
    await laRondaQuedaCreada()
    expect(m.captureError).toHaveBeenCalledTimes(1)
  })

  it('el cliente que no se puede crear tampoco', async () => {
    m.createClient.mockImplementation(() => { throw new Error('sin storage') })
    await laRondaQuedaCreada()
    expect(m.trackEvent).not.toHaveBeenCalled()
  })
})

describe('doble toque en crear', () => {
  it('dos toques antes del siguiente render mandan un solo POST', async () => {
    const { result } = renderHook(() => useCrearRonda(args()))
    await act(async () => { await Promise.all([result.current.crear(), result.current.crear()]) })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('si falló, se puede volver a crear; si ya se creó, no', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('sin red'))
    const { result } = renderHook(() => useCrearRonda(args()))
    await act(() => result.current.crear())
    expect(result.current.creada).toBeNull()
    const alTocar = result.current.crear
    await act(() => alTocar())
    await act(() => alTocar())
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.current.creada).toEqual({ codigo: 'ABC123' })
  })
})
