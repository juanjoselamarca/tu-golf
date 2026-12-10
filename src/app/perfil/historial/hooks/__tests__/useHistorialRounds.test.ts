/**
 * reload() trae SOLO las rondas del dueño: la RLS `public_rounds` deja leer rondas públicas
 * de otros jugadores (en prod hay), así que sin el filtro la lista se llenaba con ellas.
 */
import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useHistorialRounds } from '../useHistorialRounds'

const filtros: Array<[string, unknown]> = []
vi.mock('@/lib/supabase', () => ({
  createClient: () => {
    const b: Record<string, unknown> = {}
    b.from = () => b
    b.select = () => b
    b.eq = (col: string, val: unknown) => { filtros.push([col, val]); return b }
    b.or = () => b
    b.order = () => b
    b.limit = () => Promise.resolve({ data: [{ id: 'mia' }], error: null })
    return b
  },
}))

describe('useHistorialRounds.reload', () => {
  it('filtra por el dueño de la lista', async () => {
    const { result } = renderHook(() => useHistorialRounds({ userId: 'u1', initialRounds: [], initialLoadError: false }))
    await act(async () => { await result.current.reload() })
    expect(filtros).toContainEqual(['user_id', 'u1'])
    expect(result.current.rounds).toEqual([{ id: 'mia' }])
  })

  it('sin usuario no consulta nada (no puede traer rondas ajenas)', async () => {
    filtros.length = 0
    const { result } = renderHook(() => useHistorialRounds({ userId: null, initialRounds: [], initialLoadError: false }))
    await act(async () => { await result.current.reload() })
    expect(filtros).toEqual([])
  })
})
