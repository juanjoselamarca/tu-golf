// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const fetchJsonConPlazo = vi.fn()
vi.mock('@/lib/red/fetch-json-con-plazo', () => ({ fetchJsonConPlazo: (...a: unknown[]) => fetchJsonConPlazo(...a) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useHandicapDeEquiposPropuestos } from './useHandicapDeEquiposPropuestos'

const equipos = [['a', 'b'], ['c', 'd']]

beforeEach(() => { fetchJsonConPlazo.mockReset() })

describe('useHandicapDeEquiposPropuestos', () => {
  it('bola compartida: pide el HCP al servidor y lo devuelve en el orden de los equipos', async () => {
    fetchJsonConPlazo.mockResolvedValue({ res: { ok: true }, json: { equipos: [{ calculado: 4 }, { calculado: null }] } })
    const h = renderHook(() => useHandicapDeEquiposPropuestos({ slug: 's', equipos, firma: 'f', activo: true, conColumna: true }))
    expect(h.result.current.hcp).toEqual({ estado: 'leyendo' })
    await waitFor(() => expect(h.result.current.hcp).toEqual({ estado: 'listo', valores: [4, null] }))
    expect(fetchJsonConPlazo).toHaveBeenCalledTimes(1)
  })

  it('mejor bola (sin HCP de equipo): no hay POST ni columna, tampoco «leyendo» ni error', () => {
    const h = renderHook(() => useHandicapDeEquiposPropuestos({ slug: 's', equipos, firma: 'f', activo: true, conColumna: false }))
    expect(h.result.current.hcp).toEqual({ estado: 'sin-columna' })
    expect(fetchJsonConPlazo).not.toHaveBeenCalled()
  })

  it('si falla la lectura: error (la pantalla ofrece reintentar)', async () => {
    fetchJsonConPlazo.mockRejectedValue(new Error('red'))
    const h = renderHook(() => useHandicapDeEquiposPropuestos({ slug: 's', equipos, firma: 'f', activo: true, conColumna: true }))
    await waitFor(() => expect(h.result.current.hcp).toEqual({ estado: 'error' }))
  })
})
