import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const leer = vi.hoisted(() => ({ slug: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/data/torneos-dos-formatos', () => ({ fetchSlugDelEventoDelTorneo: leer.slug }))

import { destinoDeLaSalidaDelScorer, useSalirDelScorer } from './useSalirDelScorer'

describe('la flecha de salir del scorer (simulación LB Open 8-dic)', () => {
  beforeEach(() => { leer.slug.mockReset() })

  it('tarjeta de un evento: a la portada del evento, sin que la portada lo devuelva a esta tarjeta', () => {
    expect(destinoDeLaSalidaDelScorer('ABC', 'lb-open')).toBe('/evento/lb-open?portada=1')
  })
  it('ronda libre o torneo suelto: a la ronda, como siempre', () => {
    expect(destinoDeLaSalidaDelScorer('ABC', null)).toBe('/ronda-libre/ABC')
  })

  it('antes de leer el evento sale a la ronda; leído, a su portada', async () => {
    leer.slug.mockResolvedValue('lb-open')
    const { result } = renderHook(() => useSalirDelScorer('ABC', 't-ryder'))
    expect(result.current).toBe('/ronda-libre/ABC')
    await waitFor(() => expect(leer.slug).toHaveBeenCalledWith(expect.anything(), 't-ryder'))
    await waitFor(() => expect(result.current).toBe('/evento/lb-open?portada=1'))
  })

  it('sin señal (la lectura falla) o sin torneo: la flecha igual sale, a la ronda', async () => {
    leer.slug.mockRejectedValue(new Error('sin red'))
    const { result } = renderHook(() => useSalirDelScorer('ABC', 't-ryder'))
    await waitFor(() => expect(leer.slug).toHaveBeenCalled())
    await act(async () => { await Promise.resolve() })
    expect(result.current).toBe('/ronda-libre/ABC')
    expect(renderHook(() => useSalirDelScorer('XYZ', undefined)).result.current).toBe('/ronda-libre/XYZ')
  })
})
