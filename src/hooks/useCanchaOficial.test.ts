import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const maybeSingle = vi.fn()
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({ from: () => ({ select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: () => maybeSingle(id) }) }) }) }),
}))
import { useCanchaOficial } from './useCanchaOficial'
import { fetchCanchaOficial } from '@/lib/data/catalogo-de-canchas'

describe('useCanchaOficial', () => {
  beforeEach(() => { maybeSingle.mockReset() })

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

  it('sin red la lectura devuelve null, no revienta', async () => {
    maybeSingle.mockRejectedValue(new Error('Failed to fetch'))
    await expect(fetchCanchaOficial('c1')).resolves.toBeNull()
  })

  it('una cancha escrita a mano no se busca y va tal cual', () => {
    const { result } = renderHook(() => useCanchaOficial(null, 'Augusta National'))
    expect(result.current).toBe('Augusta National')
    expect(maybeSingle).not.toHaveBeenCalled()
  })
})
