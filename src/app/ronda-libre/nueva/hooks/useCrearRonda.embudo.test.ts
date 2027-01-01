// @vitest-environment jsdom
// `ronda_creada` lleva la visita del embudo además de lo que siempre mandó.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const m = vi.hoisted(() => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/analytics', () => ({ trackEvent: m.trackEvent }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))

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
})
