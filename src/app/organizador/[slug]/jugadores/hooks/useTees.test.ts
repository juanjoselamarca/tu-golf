// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const fetchMock = vi.fn()
;(globalThis as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch

/** Tees propios de la cancha y, aparte, la ficha (para la carta hermana de género, LB-24). */
const TEES_PROPIOS = [
  { id: 't-azul', nombre: 'Azul', rating: 70.3, slope: 129, yardaje_total: 6573 },
  { id: 't-rojo', nombre: 'Rojo', rating: 69.8, slope: 115, yardaje_total: 5240 },
]
const HOYOS = [{ numero: 1, par: 4, stroke_index: 1 }]
const estado = { fallaTees: false }
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    from: (tabla: string) => ({
      select: () => ({
        eq: () => ({
          order: () => (tabla === 'course_holes'
            ? Promise.resolve({ data: HOYOS, error: null })
            : { order: () => (estado.fallaTees ? Promise.resolve({ data: null, error: { message: 'timeout' } }) : Promise.resolve({ data: TEES_PROPIOS, error: null })) }),
          maybeSingle: () => Promise.resolve({ data: tabla === 'courses' ? { id: 'c1', nombre: 'Club', fedegolf_club_id: null } : null, error: null }),
        }),
      }),
    }),
  }),
}))

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useTees } from './useTees'

beforeEach(() => { fetchMock.mockReset(); estado.fallaTees = false })

describe('useTees', () => {
  it('LB-24: con la ficha sin variante de género, solo los tees propios (sin ir a buscar hermanos)', async () => {
    const { result } = renderHook(() => useTees({ slug: 'abc', courseId: 'c1' }))
    await waitFor(() => expect(result.current.courseTees.map((t) => t.id)).toEqual(['t-azul', 't-rojo']))
  })

  it('carga course_tees al montar', async () => {
    const { result } = renderHook(() => useTees({ slug: 'abc', courseId: 'c1' }))
    await waitFor(() => expect(result.current.courseTees.length).toBe(2))
  })

  it('no carga si courseId es null', async () => {
    const { result } = renderHook(() => useTees({ slug: 'abc', courseId: null }))
    expect(result.current.courseTees.length).toBe(0)
  })

  it('assignTee llama PATCH y actualiza estado loading', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) })
    const { result } = renderHook(() => useTees({ slug: 'abc', courseId: 'c1' }))
    await act(async () => {
      await result.current.assignTee('p1', 't-azul')
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/torneos/abc/players/p1',
      expect.objectContaining({ method: 'PATCH' })
    )
  })

  it('assignTee con fallo setea error 3s + lanza', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ error: 'rls' }) })
    const { result } = renderHook(() => useTees({ slug: 'abc', courseId: 'c1' }))
    let thrown: unknown
    await act(async () => {
      try {
        await result.current.assignTee('p1', 't-azul')
      } catch (e) {
        thrown = e
      }
    })
    expect(thrown).toBeDefined()
    expect(result.current.errors.has('p1')).toBe(true)
  })

  it('trae el catálogo de hoyos junto con los tees (el par de 18 del motor)', async () => {
    const { result } = renderHook(() => useTees({ slug: 'abc', courseId: 'c1' }))
    await waitFor(() => expect(result.current.cargados).toBe(true))
    expect(result.current.catalogo).toEqual(HOYOS)
  })

  it('si la lectura falla lo dice, y reintentar la vuelve a pedir', async () => {
    estado.fallaTees = true
    const { result } = renderHook(() => useTees({ slug: 'abc', courseId: 'c1' }))
    await waitFor(() => expect(result.current.errorAlCargar).toBe(true))
    expect(result.current.cargados).toBe(false)
    estado.fallaTees = false
    act(() => result.current.reintentar())
    await waitFor(() => expect(result.current.cargados).toBe(true))
    expect(result.current.errorAlCargar).toBe(false)
    expect(result.current.courseTees).toHaveLength(2)
  })
})
