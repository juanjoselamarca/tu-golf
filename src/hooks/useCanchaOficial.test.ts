import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const maybeSingle = vi.fn()
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({ from: () => ({ select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: () => maybeSingle(id) }) }) }) }),
}))
import { useCanchaOficial } from './useCanchaOficial'
import { fetchFichaDeLaCancha } from '@/lib/data/catalogo-de-canchas'

describe('useCanchaOficial', () => {
  beforeEach(() => { maybeSingle.mockReset(); captureError.mockReset() })

  // Nombres reales de prod (31-dic-2026).
  it.each([
    ['Azul - Roja', 'C.G. Rocas De Santo Domingo - Azul - Roja (VARONES)', 'C.G. Rocas De Santo Domingo (Azul - Roja)'],
    ['Los Leones', 'C.G. Los Leones - Los Leones (VARONES)', 'C.G. Los Leones'],
    ['Sur - Norte', 'C.G. Las Brisas De Santo Domingo - Sur - Norte (DAMAS)', 'C.G. Las Brisas De Santo Domingo (Sur - Norte)'],
  ])('%s: el nombre sale de la ficha de la cancha', async (enLaRonda, nombre, esperado) => {
    maybeSingle.mockResolvedValue({ data: { nombre, fedegolf_club_id: null } })
    const { result } = renderHook(() => useCanchaOficial('c1', enLaRonda))
    await waitFor(() => expect(result.current).toBe(esperado))
  })

  it('mientras llega, y si no hay ficha: el nombre de la ronda, sin el género', async () => {
    maybeSingle.mockResolvedValue({ data: null })
    const { result } = renderHook(() => useCanchaOficial('c1', 'C.G. Los Leones - Los Leones (VARONES)'))
    expect(result.current).toBe('C.G. Los Leones')
    await act(async () => {})
    expect(result.current).toBe('C.G. Los Leones')
  })

  it('ficha de un club no federado: el nombre que la ronda ya muestra, no el de la ficha', async () => {
    maybeSingle.mockResolvedValue({ data: { nombre: 'Fundo Los Robles - Hoyos 1-9', fedegolf_club_id: null } })
    const { result } = renderHook(() => useCanchaOficial('c1', 'Cancha del Fundo'))
    await act(async () => {})
    expect(result.current).toBe('Cancha del Fundo')
  })

  it('entró sin señal: al volver la conexión lee la ficha', async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } })
    maybeSingle.mockResolvedValue({ data: { nombre: 'C.G. Rocas De Santo Domingo - Azul - Roja (VARONES)', fedegolf_club_id: 17 } })
    const { result } = renderHook(() => useCanchaOficial('c1', 'Azul - Roja'))
    await act(async () => {})
    expect(result.current).toBe('Azul - Roja')
    await act(async () => { window.dispatchEvent(new Event('online')) })
    expect(result.current).toBe('C.G. Rocas De Santo Domingo (Azul - Roja)')
  })

  it('sin red la lectura devuelve null, no revienta', async () => {
    maybeSingle.mockRejectedValue(new Error('Failed to fetch'))
    await expect(fetchFichaDeLaCancha('c1')).resolves.toBeNull()
    expect(captureError).not.toHaveBeenCalled()
  })

  it('sin permiso para leer: null y queda reportado', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: 'permission denied', code: '42501' } })
    await expect(fetchFichaDeLaCancha('c1')).resolves.toBeNull()
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('una cancha escrita a mano no se busca y va tal cual', () => {
    const { result } = renderHook(() => useCanchaOficial(null, 'Augusta National'))
    expect(result.current).toBe('Augusta National')
    expect(maybeSingle).not.toHaveBeenCalled()
  })
})
