// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const captura = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError: captura }))

import { useCrucesDeLaLlave } from './useCrucesDeLaLlave'

const CRUCE = { ronda: 1, posicion: 0, a: 'a', b: 'b', siembraA: 1, siembraB: 2, ganador: null, decision: null, groupId: 'g' }
const responder = (ok: boolean, cuerpo: unknown) => {
  const f = vi.fn(async (..._a: unknown[]) => ({ ok, json: async () => cuerpo }))
  vi.stubGlobal('fetch', f)
  return f
}
afterEach(() => { vi.unstubAllGlobals(); captura.mockReset() })

describe('useCrucesDeLaLlave', () => {
  it('sin llave (inactivo): no lee y no hace esperar a la hoja', () => {
    const f = responder(true, { filas: [] })
    const { result } = renderHook(() => useCrucesDeLaLlave({ slug: 's', activo: false, firma: 'x' }))
    expect(f).not.toHaveBeenCalled()
    expect(result.current).toMatchObject({ llave: undefined, cargada: true })
  })

  it('lee los cruces del GET de la llave', async () => {
    const f = responder(true, { filas: [CRUCE] })
    const { result } = renderHook(() => useCrucesDeLaLlave({ slug: 's', activo: true, firma: 'x' }))
    expect(result.current.cargada).toBe(false)
    await waitFor(() => expect(result.current.cargada).toBe(true))
    expect(result.current.llave).toEqual({ cruces: [CRUCE] })
    expect(f.mock.calls[0][0]).toBe('/api/torneos/s/llave')
  })

  it('relee cuando cambia la firma (armar crea grupos; borrar la desarma)', async () => {
    const f = responder(true, { filas: [] })
    const { result, rerender } = renderHook((p: { firma: string }) => useCrucesDeLaLlave({ slug: 's', activo: true, firma: p.firma }), { initialProps: { firma: 'a' } })
    await waitFor(() => expect(result.current.llave).toEqual({ cruces: [] }))
    responder(true, { filas: [CRUCE] })
    rerender({ firma: 'b' })
    await waitFor(() => expect(result.current.llave).toEqual({ cruces: [CRUCE] }))
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('lectura fallida: no afirma nada de la llave (undefined) pero no deja la hoja esperando', async () => {
    responder(false, { error: 'x' })
    const { result } = renderHook(() => useCrucesDeLaLlave({ slug: 's', activo: true, firma: 'x' }))
    await waitFor(() => expect(result.current.cargada).toBe(true))
    expect(result.current.llave).toBeUndefined()
  })

  it('sin conexión: Sentry como warning, y lo mismo', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    const { result } = renderHook(() => useCrucesDeLaLlave({ slug: 's', activo: true, firma: 'x' }))
    await waitFor(() => expect(result.current.cargada).toBe(true))
    expect(result.current.llave).toBeUndefined()
    expect(captura).toHaveBeenCalledWith(expect.any(TypeError), expect.objectContaining({ level: 'warning' }))
  })
})
