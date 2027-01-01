// @vitest-environment jsdom
// Mala señal en la cancha: las rondas recientes no vuelven nunca. La pantalla no puede quedar cargando para siempre.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

// El router de Next es estable entre renders: el efecto corre una vez.
const router = vi.hoisted(() => ({ push: () => {} }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1', user_metadata: {}, email: null } } }) } }),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/data/ronda-libre-nueva', () => ({
  fetchPerfilCreador: async () => ({ nombre: 'Ana', indice: 12.4, genero: 'F' }),
  // Nunca resuelve: la lectura quedó colgada.
  fetchRondasRecientes: () => new Promise(() => {}),
}))

import { PLAZO_PARA_CARGAR_MS, useCreadorDeRonda } from './useCreadorDeRonda'

afterEach(() => vi.useRealTimers())

describe('useCreadorDeRonda — una lectura que no vuelve', () => {
  it('pasado el plazo queda cargado, con el perfil que sí llegó', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useCreadorDeRonda())
    await act(async () => { await vi.advanceTimersByTimeAsync(PLAZO_PARA_CARGAR_MS - 1) })
    expect(result.current.cargado).toBe(false)
    expect(result.current.nombre).toBe('Ana')
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(result.current.cargado).toBe(true)
    expect(result.current.rondasRecientes).toEqual([])
    // No llegaron: no es lo mismo que «no tiene rondas», y la medición del embudo lo distingue.
    expect(result.current.rondasLeidas).toBe(false)
  })
})
