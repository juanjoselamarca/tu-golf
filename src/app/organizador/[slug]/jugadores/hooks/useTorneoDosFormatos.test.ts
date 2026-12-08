// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const fetchMock = vi.fn()
;(globalThis as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useTorneoDosFormatos, mensajeDelError, REINTENTO_RELECTURA_MS } from './useTorneoDosFormatos'

const responder = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

const VINCULO = {
  id: 'e1', slug: 'lb-open-x', nombre: 'LB Open', compartible: false,
  primero: { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', formato_juego: null, hole_count: 18, hoyo_inicio: 1 },
  segundo: { id: 't2', slug: 'ph', name: 'Padre-Hijo', status: 'draft', formato_juego: null, hole_count: 18, hoyo_inicio: 1 },
}
const CANDIDATO = { id: 't2', slug: 'ph', name: 'Padre-Hijo', status: 'draft', date_start: '2026-12-10', mismaFecha: true }

beforeEach(() => { fetchMock.mockReset() })

describe('useTorneoDosFormatos', () => {
  it('carga candidatos sin vínculo', async () => {
    fetchMock.mockImplementationOnce(() => responder(200, { vinculo: null, candidatos: [CANDIDATO] }))
    const { result } = renderHook(() => useTorneoDosFormatos('ryder'))
    await waitFor(() => expect(result.current.cargando).toBe(false))
    expect(result.current.candidatos).toHaveLength(1)
    expect(result.current.errorDeCarga).toBe(false)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/torneos/ryder/dos-formatos')
  })

  it('lectura fallida → errorDeCarga (no «sin vínculo» falso)', async () => {
    fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
    const { result } = renderHook(() => useTorneoDosFormatos('ryder'))
    await waitFor(() => expect(result.current.cargando).toBe(false))
    expect(result.current.errorDeCarga).toBe(true)
  })

  it('vincular manda el orden y el nombre recortado; queda el vínculo', async () => {
    fetchMock
      .mockImplementationOnce(() => responder(200, { vinculo: null, candidatos: [CANDIDATO] }))
      .mockImplementationOnce(() => responder(200, { vinculo: VINCULO, candidatos: [] }))
    const { result } = renderHook(() => useTorneoDosFormatos('ryder'))
    await waitFor(() => expect(result.current.cargando).toBe(false))
    let ok = false
    await act(async () => { ok = await result.current.vincular('t2', '  LB Open ', true) })
    expect(ok).toBe(true)
    const [, init] = fetchMock.mock.calls[1]
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ otroTorneoId: 't2', nombre: 'LB Open', esteArriba: true })
    expect(result.current.vinculo?.slug).toBe('lb-open-x')
  })

  it('error del servidor se traduce y no pierde el estado', async () => {
    fetchMock
      .mockImplementationOnce(() => responder(200, { vinculo: null, candidatos: [CANDIDATO] }))
      .mockImplementationOnce(() => responder(409, { error: 'ya_vinculado' }))
    const { result } = renderHook(() => useTorneoDosFormatos('ryder'))
    await waitFor(() => expect(result.current.cargando).toBe(false))
    await act(async () => { await result.current.vincular('t2', 'LB', true) })
    expect(result.current.error).toBe(mensajeDelError('ya_vinculado'))
    expect(result.current.candidatos).toHaveLength(1)
    expect(result.current.guardando).toBe(false)
  })

  it('invertir orden y desvincular', async () => {
    fetchMock
      .mockImplementationOnce(() => responder(200, { vinculo: VINCULO, candidatos: [] }))
      .mockImplementationOnce(() => responder(200, { vinculo: { ...VINCULO, primero: VINCULO.segundo, segundo: VINCULO.primero }, candidatos: [] }))
      .mockImplementationOnce(() => responder(200, { vinculo: null, candidatos: [CANDIDATO] }))
    const { result } = renderHook(() => useTorneoDosFormatos('ryder'))
    await waitFor(() => expect(result.current.cargando).toBe(false))
    await act(async () => { await result.current.invertirOrden() })
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ nombre: 'LB Open', invertirOrden: true })
    expect(result.current.vinculo?.primero.id).toBe('t2')
    await act(async () => { await result.current.desvincular() })
    expect(fetchMock.mock.calls[2][1].method).toBe('DELETE')
    expect(result.current.vinculo).toBeNull()
  })

  // Simulación LB 02-dic: al abrir inscripciones la tarjeta seguía en «Borrador» y la portada no se ofrecía.
  it('al cambiar el status del torneo relee el vínculo (la portada pasa a compartible)', async () => {
    fetchMock.mockImplementationOnce(() => responder(200, { vinculo: VINCULO, candidatos: [] }))
    const { result, rerender } = renderHook(({ status }) => useTorneoDosFormatos('ryder', status), { initialProps: { status: 'draft' } })
    await waitFor(() => expect(result.current.vinculo?.compartible).toBe(false))
    const abierto = { ...VINCULO, compartible: true, segundo: { ...VINCULO.segundo, status: 'open' } }
    fetchMock.mockImplementationOnce(() => responder(200, { vinculo: abierto, candidatos: [] }))
    rerender({ status: 'open' })
    await waitFor(() => expect(result.current.vinculo?.compartible).toBe(true))
    expect(result.current.cargando).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('una relectura de fondo que falla deja la tarjeta como estaba (sin aviso de error)', async () => {
    fetchMock.mockImplementationOnce(() => responder(200, { vinculo: VINCULO, candidatos: [] }))
    const { result, rerender } = renderHook(({ status }) => useTorneoDosFormatos('ryder', status), { initialProps: { status: 'draft' } })
    await waitFor(() => expect(result.current.vinculo).not.toBeNull())
    fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
    rerender({ status: 'open' })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    await new Promise(r => setTimeout(r, 0))
    expect(result.current.errorDeCarga).toBe(false)
    expect(result.current.vinculo?.slug).toBe('lb-open-x')
  })

  it('una relectura que salió antes de vincular no pisa el vínculo recién escrito (relee)', async () => {
    fetchMock.mockImplementationOnce(() => responder(200, { vinculo: null, candidatos: [CANDIDATO] }))
    const { result, rerender } = renderHook(({ status }) => useTorneoDosFormatos('ryder', status), { initialProps: { status: 'draft' } })
    await waitFor(() => expect(result.current.cargando).toBe(false))
    let soltarGet!: () => void
    fetchMock.mockImplementationOnce(() => new Promise<Response>(res => {
      soltarGet = () => res(new Response(JSON.stringify({ vinculo: null, candidatos: [CANDIDATO] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }))
    rerender({ status: 'open' })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    fetchMock.mockImplementationOnce(() => responder(200, { vinculo: VINCULO, candidatos: [] }))
    await act(async () => { await result.current.vincular('t2', 'LB Open', true) })
    expect(result.current.vinculo?.slug).toBe('lb-open-x')
    fetchMock.mockImplementationOnce(() => responder(200, { vinculo: VINCULO, candidatos: [] }))
    await act(async () => { soltarGet() })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4))
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
    expect(result.current.vinculo?.slug).toBe('lb-open-x')
  })

  it('el reintento automático es uno solo y no corre tras desmontar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      fetchMock.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')))
      const { unmount } = renderHook(() => useTorneoDosFormatos('ryder', 'draft'))
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
      await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_RELECTURA_MS * 3) })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      unmount()
      const { unmount: unmount2 } = renderHook(() => useTorneoDosFormatos('ryder', 'draft'))
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
      unmount2()
      await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_RELECTURA_MS * 2) })
      expect(fetchMock).toHaveBeenCalledTimes(3)
    } finally {
      fetchMock.mockReset()
      vi.useRealTimers()
    }
  })

  it('una relectura de fondo que falla se reintenta una vez y deja la tarjeta al día', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      fetchMock.mockImplementationOnce(() => responder(200, { vinculo: VINCULO, candidatos: [] }))
      const { result, rerender } = renderHook(({ status }) => useTorneoDosFormatos('ryder', status), { initialProps: { status: 'draft' } })
      await waitFor(() => expect(result.current.vinculo).not.toBeNull())
      fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
      const abierto = { ...VINCULO, compartible: true }
      fetchMock.mockImplementationOnce(() => responder(200, { vinculo: abierto, candidatos: [] }))
      rerender({ status: 'open' })
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
      await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_RELECTURA_MS) })
      await waitFor(() => expect(result.current.vinculo?.compartible).toBe(true))
      expect(fetchMock).toHaveBeenCalledTimes(3)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('mensajeDelError', () => {
  it('sin voseo y con fallback', () => {
    expect(mensajeDelError(undefined)).toMatch(/inténtalo/)
    expect(mensajeDelError('torneo_ajeno')).toBe('Solo puedes vincular torneos que organizas.')
    expect(mensajeDelError('tope_admins')).toBe('Juntos, los dos torneos tendrían más de 4 administradores contando al dueño.')
  })
})
