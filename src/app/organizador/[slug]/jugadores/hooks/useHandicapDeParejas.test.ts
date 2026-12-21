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
    fetchMock.mockResolvedValue(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 11, hoyos: 18, hoyoInicio: null }] }))
    const { result } = renderHook(() => useHandicapDeParejas(props))
    await waitFor(() => expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 11, hoyos: 18, hoyoInicio: null }))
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
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }] }))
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
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 12, hoyos: 18, hoyoInicio: null }] }))
    expect(await guardar(result, 12)).toBeNull()
    expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 12, hoyos: 18, hoyoInicio: null })
    expect(onGuardado).toHaveBeenCalledTimes(1)
  })

  it('guardar cortado que no llegó: avisa sin conexión y muestra lo que quedó', async () => {
    const { result, onGuardado } = await montado()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }] }))
    expect(await guardar(result, 12)).toBe('Sin conexión. Revisa la señal y vuelve a intentar.')
    expect(onGuardado).not.toHaveBeenCalled()
  })

  it('un 502 en HTML no culpa a la señal', async () => {
    const { result } = await montado()
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }] }))
    expect(await guardar(result, 12)).toBe('No se pudo guardar el hándicap. Intenta de nuevo.')
  })

  it('un 409 de otro cambio devuelve el mensaje del servidor y muestra lo que quedó', async () => {
    const { result, onGuardado } = await montado()
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'Otro cambio ganó.' }))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 10, hoyos: 18, hoyoInicio: null }] }))
    expect(await guardar(result, 12)).toBe('Otro cambio ganó.')
    expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 10, hoyos: 18, hoyoInicio: null })
    expect(onGuardado).not.toHaveBeenCalled()
  })

  it('un 409 por el propio guardado anterior (ya está el número pedido) es éxito', async () => {
    const { result } = await montado()
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'Otro cambio ganó.' }))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 12, hoyos: 18, hoyoInicio: null }] }))
    expect(await guardar(result, 12)).toBeNull()
  })

  it('volver al calculado de una pareja que la relectura ya no trae (409) no es éxito', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 11, hoyos: 18, hoyoInicio: null }] }))
    const onGuardado = vi.fn()
    const { result } = renderHook(() => useHandicapDeParejas({ ...props, onGuardado }))
    await waitFor(() => expect(result.current.parejas.get('g1')).toBeDefined())
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'Esa pareja ya no existe.' }))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [] }))
    expect(await guardar(result, 9)).toBe('Esa pareja ya no existe.')
    expect(onGuardado).not.toHaveBeenCalled()
  })

  it('un 409 «en juego» con el torneo ya iniciado deja el motivo', async () => {
    const { result, onGuardado } = await montado()
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'Esta pareja ya está jugando.' }))
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'Solo se puede iniciar un torneo en borrador.' }))
    expect(await guardar(result, 12)).toBe('Esta pareja ya está jugando.')
    expect(onGuardado).not.toHaveBeenCalled()
  })

  it('si la relectura también falla: deja el motivo y vuelve a leer después', async () => {
    const { result, onGuardado } = await montado()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 12, hoyos: 18, hoyoInicio: null }] }))
    expect(await guardar(result, 12)).toBe('Sin conexión. Revisa la señal y vuelve a intentar.')
    expect(onGuardado).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 12, hoyos: 18, hoyoInicio: null }))
  })

  it('un 400 se muestra sin releer al tiro', async () => {
    const { result } = await montado()
    fetchMock.mockResolvedValueOnce(respuesta(400, { error: 'Va de 0 a 36.' }))
    fetchMock.mockResolvedValue(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }] }))
    expect(await guardar(result, 12)).toBe('Va de 0 a 36.')
  })

  it('una verificación lenta no pisa una lectura más nueva', async () => {
    let soltarVerificacion: (r: Response) => void = () => {}
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }] }))
    const onGuardado = vi.fn()
    const { result, rerender } = renderHook((p: typeof props) => useHandicapDeParejas({ ...p, onGuardado }), { initialProps: props })
    await waitFor(() => expect(result.current.parejas.get('g1')).toBeDefined())
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockImplementationOnce(() => new Promise<Response>((ok) => { soltarVerificacion = ok }))
    let pendiente: Promise<string | null> = Promise.resolve(null)
    await act(async () => { pendiente = result.current.guardar('g1', 12) })
    // Cambia un índice: el efecto relee y trae el calculado nuevo antes que la verificación.
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 7, comite: null, hoyos: 18, hoyoInicio: null }] }))
    rerender({ ...props, firma: 'f2' })
    await waitFor(() => expect(result.current.parejas.get('g1')).toEqual({ calculado: 7, comite: null, hoyos: 18, hoyoInicio: null }))
    await act(async () => {
      soltarVerificacion(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }] }))
      await pendiente
    })
    expect(result.current.parejas.get('g1')).toEqual({ calculado: 7, comite: null, hoyos: 18, hoyoInicio: null })
  })

  describe('una lectura descartada por una verificación más nueva igual resuelve el aviso', () => {
    const preparar = async (finalLecturaE: 'ok' | 'falla') => {
      // 1. La lectura inicial falla: aviso con «Reintentar».
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      const onGuardado = vi.fn()
      const { result } = renderHook(() => useHandicapDeParejas({ ...props, onGuardado }))
      await waitFor(() => expect(result.current.errorLectura).toBe(true))
      // 2. Un PUT en vuelo y, mientras, «Reintentar» deja la lectura E pendiente.
      let soltarPut: (r: Response) => void = () => {}
      let soltarE: (r: Response) => void = () => {}
      let fallarE: (e: Error) => void = () => {}
      fetchMock.mockImplementationOnce(() => new Promise<Response>((ok) => { soltarPut = ok }))
      let pendiente: Promise<string | null> = Promise.resolve(null)
      act(() => { pendiente = result.current.guardar('g1', 12) })
      fetchMock.mockImplementationOnce(() => new Promise<Response>((ok, falla) => { soltarE = ok; fallarE = falla }))
      act(() => { result.current.releer() })
      await waitFor(() => expect(result.current.reintentando).toBe(true))
      // 3. El PUT responde 500 y la verificación (más nueva que E) pasa.
      fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: 12, hoyos: 18, hoyoInicio: null }] }))
      await act(async () => {
        soltarPut(respuesta(500, { error: 'Falla del servidor.' }))
        await pendiente
      })
      // 4. Se resuelve E.
      await act(async () => {
        if (finalLecturaE === 'ok') soltarE(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }] }))
        else fallarE(new TypeError('Failed to fetch'))
      })
      return result
    }

    it('E vuelve bien: sin aviso, sin «Reintentando…» y con el mapa de la verificación', async () => {
      const result = await preparar('ok')
      await waitFor(() => expect(result.current.reintentando).toBe(false))
      expect(result.current.errorLectura).toBe(false)
      expect(result.current.parejas.get('g1')).toEqual({ calculado: 9, comite: 12, hoyos: 18, hoyoInicio: null })
    })

    it('E falla: sin «Reintentando…» pegado y sin bloquear las tarjetas', async () => {
      const result = await preparar('falla')
      await waitFor(() => expect(result.current.reintentando).toBe(false))
      expect(result.current.errorLectura).toBe(false)
    })
  })

  it('un guardado exitoso no lo pisa una lectura que salió antes', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [
      { grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }, { grupoId: 'g2', calculado: 8, comite: null, hoyos: 18, hoyoInicio: null },
    ] }))
    const { result } = renderHook(() => useHandicapDeParejas(props))
    await waitFor(() => expect(result.current.parejas.get('g2')).toBeDefined())
    // A: el PUT se corta y la verificación queda pendiente.
    let soltarVerificacion: (r: Response) => void = () => {}
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockImplementationOnce(() => new Promise<Response>((ok) => { soltarVerificacion = ok }))
    let pendienteA: Promise<string | null> = Promise.resolve(null)
    await act(async () => { pendienteA = result.current.guardar('g1', 12) })
    // B: se guarda bien.
    fetchMock.mockResolvedValueOnce(respuesta(200, { comite: 12 }))
    fetchMock.mockResolvedValue(respuesta(200, { parejas: [
      { grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }, { grupoId: 'g2', calculado: 8, comite: 12, hoyos: 18, hoyoInicio: null },
    ] }))
    let errorB: string | null = 'sin llamar'
    await act(async () => { errorB = await result.current.guardar('g2', 12) })
    expect(errorB).toBeNull()
    // Vuelve la verificación de A con B todavía sin el número.
    await act(async () => {
      soltarVerificacion(respuesta(200, { parejas: [
        { grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }, { grupoId: 'g2', calculado: 8, comite: null, hoyos: 18, hoyoInicio: null },
      ] }))
      await pendienteA
    })
    await waitFor(() => expect(result.current.parejas.get('g2')).toEqual({ calculado: 8, comite: 12, hoyos: 18, hoyoInicio: null }))
    expect(result.current.errorLectura).toBe(false)
  })
  it('un guardado que vuelve después de una relectura no repone el calculado viejo', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 9, comite: null, hoyos: 18, hoyoInicio: null }] }))
    const { result, rerender } = renderHook((pr) => useHandicapDeParejas(pr), { initialProps: props })
    await waitFor(() => expect(result.current.parejas.get('g1')).toBeDefined())
    let soltarPut: (r: Response) => void = () => {}
    fetchMock.mockImplementationOnce(() => new Promise<Response>((ok) => { soltarPut = ok }))
    let pendiente: Promise<string | null> = Promise.resolve(null)
    await act(async () => { pendiente = result.current.guardar('g1', 15) })
    // Se asignan tees mientras el PUT viaja: la relectura trae el calculado nuevo y vuelve antes.
    fetchMock.mockResolvedValueOnce(respuesta(200, { parejas: [{ grupoId: 'g1', calculado: 14, comite: null, hoyos: 18, hoyoInicio: null }] }))
    rerender({ ...props, firma: 'f2' })
    await waitFor(() => expect(result.current.parejas.get('g1')?.calculado).toBe(14))
    await act(async () => { soltarPut(respuesta(200, { comite: 15 })); await pendiente })
    expect(result.current.parejas.get('g1')).toEqual({ calculado: 14, comite: 15, hoyos: 18, hoyoInicio: null })
  })
})
