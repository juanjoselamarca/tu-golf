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

  const montado = async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null }] }))
    const onGuardado = vi.fn()
    const r = renderHook(() => useHandicapDeParejas({ ...props, onGuardado }))
    await waitFor(() => expect(r.result.current.parejas.get('g1')).toBeDefined())
    return { ...r, onGuardado }
  }
  const guardar = async (result: { current: ReturnType<typeof useHandicapDeParejas> }, valor: number) => {
    let error: string | null = 'sin llamar'
    await act(async () => { error = await result.current.guardar('g1', valor) })
    return error
  }

  it('guardar cortado que sí llegó: lo confirma releyendo y no avisa', async () => {
    const { result, onGuardado } = await montado()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 12 }] }))
    expect(await guardar(result, 12)).toBeNull()
    expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 12 })
    expect(onGuardado).toHaveBeenCalledTimes(1)
  })

  it('guardar cortado que no llegó: avisa sin conexión y muestra lo que quedó', async () => {
    const { result, onGuardado } = await montado()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null }] }))
    expect(await guardar(result, 12)).toBe('Sin conexión. Revisa la señal y vuelve a intentar.')
    expect(onGuardado).not.toHaveBeenCalled()
  })

  it('un 502 en HTML no culpa a la señal', async () => {
    const { result } = await montado()
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null }] }))
    expect(await guardar(result, 12)).toBe('No se pudo guardar el hándicap. Intenta de nuevo.')
  })

  it('un 409 de otro cambio devuelve el mensaje del servidor y muestra lo que quedó', async () => {
    const { result } = await montado()
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'Otro cambio ganó.' }))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 10 }] }))
    expect(await guardar(result, 12)).toBe('Otro cambio ganó.')
    expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 10 })
  })

  it('un 409 por el propio guardado anterior (ya está el número pedido) es éxito', async () => {
    const { result } = await montado()
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'Otro cambio ganó.' }))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 12 }] }))
    expect(await guardar(result, 12)).toBeNull()
  })
})
