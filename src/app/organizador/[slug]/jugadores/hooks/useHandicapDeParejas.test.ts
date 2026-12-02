// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useHandicapDeParejas } from './useHandicapDeParejas'

const fetchMock = vi.fn()

const respuesta = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const props = { slug: 'lb-open', activo: true, firma: 'f1', onGuardado: () => {} }

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useHandicapDeParejas', () => {
  it('lee sin AbortSignal.timeout (iOS 15)', async () => {
    vi.stubGlobal('AbortSignal', Object.assign(function () {}, { timeout: undefined }))
    fetchMock.mockResolvedValue(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 11 }] }))
    const { result } = renderHook(() => useHandicapDeParejas(props))
    await waitFor(() => expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 11 }))
    expect(result.current.errorLectura).toBe(false)
  })

  it('una lectura que no vuelve corta al plazo y deja el aviso con «Reintentar»', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((_u: string, init: RequestInit) => new Promise((_ok, falla) => {
      init.signal?.addEventListener('abort', () => falla(new DOMException('abortada', 'AbortError')))
    }))
    const { result } = renderHook(() => useHandicapDeParejas(props))
    await act(async () => { await vi.advanceTimersByTimeAsync(15_001) })
    expect(result.current.errorLectura).toBe(true)
    expect(result.current.reintentando).toBe(false)
  })

  it('guardar cortado por la red relee (el cambio pudo haber llegado)', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null }] }))
    const { result } = renderHook(() => useHandicapDeParejas(props))
    await waitFor(() => expect(result.current.parejas.get('g1')).toBeDefined())
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 12 }] }))
    let error: string | null = null
    await act(async () => { error = await result.current.guardar('g1', 12) })
    expect(error).toBe('Sin conexión. Revisa la señal y vuelve a intentar.')
    await waitFor(() => expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 12 }))
  })

  it('un 409 devuelve el mensaje del servidor', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null }] }))
    const { result } = renderHook(() => useHandicapDeParejas(props))
    await waitFor(() => expect(result.current.parejas.get('g1')).toBeDefined())
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'Otro cambio ganó.' }))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 10 }] }))
    let error: string | null = null
    await act(async () => { error = await result.current.guardar('g1', 12) })
    expect(error).toBe('Otro cambio ganó.')
  })
})
