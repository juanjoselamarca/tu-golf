// @vitest-environment jsdom
// Mala señal en la cancha: las rondas recientes no vuelven nunca. La pantalla no puede quedar cargando para siempre.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

// El router de Next es estable entre renders: el efecto corre una vez.
const router = vi.hoisted(() => ({ push: () => {} }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1', user_metadata: {}, email: null } } }) } }),
}))
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
const datos = vi.hoisted(() => ({ fetchRondasRecientes: vi.fn(), fetchYaCreoUnaRonda: vi.fn() }))
vi.mock('@/lib/data/ronda-libre-nueva', () => ({
  fetchPerfilCreador: async () => ({ nombre: 'Ana', indice: 12.4, genero: 'F' }),
  ...datos,
}))

import { PLAZO_PARA_CARGAR_MS, useCreadorDeRonda } from './useCreadorDeRonda'

const COLGADA = new Promise<never>(() => {})
beforeEach(() => {
  captureError.mockReset().mockResolvedValue(undefined)
  // Nunca resuelven: la lectura quedó colgada.
  datos.fetchRondasRecientes.mockReset().mockReturnValue(COLGADA)
  datos.fetchYaCreoUnaRonda.mockReset().mockReturnValue(COLGADA)
})
afterEach(() => vi.useRealTimers())

describe('useCreadorDeRonda — las rondas que lee', () => {
  it('lee 30: con esas se ordena «Has jugado con»', async () => {
    datos.fetchRondasRecientes.mockResolvedValue([])
    const { result } = renderHook(() => useCreadorDeRonda())
    await waitFor(() => expect(result.current.rondasLeidas).toBe(true))
    expect(datos.fetchRondasRecientes.mock.calls).toEqual([['u1', 30]])
  })

  it('si la lectura falla no quedan como leídas, no se reporta dos veces y la pantalla carga igual', async () => {
    datos.fetchRondasRecientes.mockResolvedValue(null)
    const { result } = renderHook(() => useCreadorDeRonda())
    await waitFor(() => expect(result.current.cargado).toBe(true))
    expect(result.current.rondasLeidas).toBe(false)
    expect(result.current.rondasRecientes).toEqual([])
    expect(captureError).not.toHaveBeenCalled()
  })
})

describe('useCreadorDeRonda — ¿ya creó una ronda?', () => {
  it.each([true, false])('dice lo que respondió la base: %s', async respuesta => {
    datos.fetchYaCreoUnaRonda.mockResolvedValue(respuesta)
    const { result } = renderHook(() => useCreadorDeRonda())
    expect(result.current.yaCreoUnaRonda).toBeNull()
    await waitFor(() => expect(result.current.yaCreoUnaRonda).toBe(respuesta))
    expect(datos.fetchYaCreoUnaRonda.mock.calls).toEqual([['u1']])
  })

  it('si falla queda sin saberse (null), se reporta, y el resto de la pantalla carga igual', async () => {
    datos.fetchRondasRecientes.mockResolvedValue([])
    datos.fetchYaCreoUnaRonda.mockRejectedValue(new Error('sin red'))
    const { result } = renderHook(() => useCreadorDeRonda())
    await waitFor(() => expect(result.current.cargado).toBe(true))
    expect(result.current.yaCreoUnaRonda).toBeNull()
    expect(captureError.mock.calls).toEqual([[expect.any(Error), { context: 'ronda-libre.nueva.ya-creo-una-ronda', userId: 'u1' }]])
  })

  it('si no vuelve, no demora la pantalla', async () => {
    datos.fetchRondasRecientes.mockResolvedValue([])
    const { result } = renderHook(() => useCreadorDeRonda())
    await waitFor(() => expect(result.current.cargado).toBe(true))
    expect(result.current.yaCreoUnaRonda).toBeNull()
  })
})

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
