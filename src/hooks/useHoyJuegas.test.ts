import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

let auth: { user: { id: string } | null } = { user: null }
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
const fetchTorneosDeHoy = vi.fn()
vi.mock('@/lib/data/hoy-juegas', () => ({ fetchTorneosDeHoy: (...a: unknown[]) => fetchTorneosDeHoy(...a) }))

import { useHoyJuegas } from './useHoyJuegas'

const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })

describe('useHoyJuegas', () => {
  beforeEach(() => {
    fetchTorneosDeHoy.mockReset()
    captureError.mockReset()
  })

  it('sin sesión no lee nada y no hay entradas', () => {
    auth = { user: null }
    const { result } = renderHook(() => useHoyJuegas())
    expect(result.current).toEqual([])
    expect(fetchTorneosDeHoy).not.toHaveBeenCalled()
  })

  it('con sesión: las entradas de los torneos de hoy', async () => {
    auth = { user: { id: 'u1' } }
    fetchTorneosDeHoy.mockResolvedValue([{
      id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', date_start: hoy, date_end: null,
      evento: { slug: 'lb-open', nombre: 'LB Open' }, primeraSalida: null, tuSalida: null,
    }])
    const { result } = renderHook(() => useHoyJuegas())
    await waitFor(() => expect(result.current).toHaveLength(1))
    expect(result.current[0].href).toBe('/evento/lb-open')
    expect(fetchTorneosDeHoy.mock.calls[0][1]).toBe('u1')
  })

  it('si la lectura falla: se reporta y no hay entradas', async () => {
    auth = { user: { id: 'u1' } }
    fetchTorneosDeHoy.mockRejectedValue(new Error('red'))
    const { result } = renderHook(() => useHoyJuegas())
    await waitFor(() => expect(captureError).toHaveBeenCalled())
    expect(result.current).toEqual([])
  })
})
