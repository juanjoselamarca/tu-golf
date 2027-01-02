// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { PantallaDeNuevaRonda } from '@/lib/interruptores'

const sesion = vi.hoisted(() => ({ getSession: vi.fn(async () => ({ data: { session: null } })) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({ auth: sesion }) }))

import { decidirPantalla, TOPE_PARA_DECIDIR_MS, usePantallaDeNuevaRonda } from './usePantallaDeNuevaRonda'

describe('decidirPantalla', () => {
  it.each<[PantallaDeNuevaRonda, string | null, string]>([
    ['apagado', null, 'clasica'], ['apagado', 'dos-pasos', 'clasica'], ['apagado', 'clasica', 'clasica'],
    ['a_pedido', null, 'clasica'], ['a_pedido', 'dos-pasos', 'dos-pasos'], ['a_pedido', 'clasica', 'clasica'], ['a_pedido', 'otra', 'clasica'],
    ['todos', null, 'dos-pasos'], ['todos', 'dos-pasos', 'dos-pasos'], ['todos', 'clasica', 'clasica'], ['todos', 'otra', 'dos-pasos'],
  ])('%s con ?pantalla=%s → %s', (interruptor, parametro, esperada) => {
    expect(decidirPantalla(interruptor, parametro)).toBe(esperada)
  })
})

describe('usePantallaDeNuevaRonda — falla cerrado', () => {
  const red = vi.fn()
  const dice = (pantalla: unknown, status = 200) => red.mockImplementation(async () => new Response(JSON.stringify({ pantalla }), { status }))
  const asentar = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })
  beforeEach(() => { red.mockReset(); sesion.getSession.mockClear(); vi.stubGlobal('fetch', red); window.history.replaceState(null, '', '/ronda-libre/nueva'); localStorage.clear() })
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

  it('parte en la clásica y pasa a la nueva cuando la respuesta lo dice', async () => {
    dice('todos')
    const { result } = renderHook(() => usePantallaDeNuevaRonda())
    expect(result.current.variante).toBe('clasica')
    await waitFor(() => expect(result.current.variante).toBe('dos-pasos'))
    expect(red.mock.calls).toEqual([['/api/ronda-libre/pantalla', expect.objectContaining({ cache: 'no-store' })]])
  })

  it.each<[string, () => void]>([
    ['la red falla', () => red.mockRejectedValue(new TypeError('sin red'))],
    ['responde 500, aunque el cuerpo diga «todos»', () => dice('todos', 500)],
    ['el valor es raro', () => dice('encendido')],
    ['el cuerpo no es JSON', () => red.mockResolvedValue(new Response('<html>'))],
    ['el cuerpo es null', () => red.mockResolvedValue(new Response('null'))],
  ])('clásica si %s', async (_, preparar) => {
    window.history.replaceState(null, '', '/ronda-libre/nueva?pantalla=dos-pasos')
    preparar()
    const { result } = renderHook(() => usePantallaDeNuevaRonda())
    await asentar()
    expect(result.current.variante).toBe('clasica')
  })

  it(`pasados ${TOPE_PARA_DECIDIR_MS} ms queda la clásica, aunque la respuesta llegue después`, async () => {
    vi.useFakeTimers()
    let responder!: (r: Response) => void
    red.mockReturnValue(new Promise<Response>(ok => { responder = ok }))
    const { result } = renderHook(() => usePantallaDeNuevaRonda())
    await act(async () => { await vi.advanceTimersByTimeAsync(TOPE_PARA_DECIDIR_MS) })
    expect((red.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(true)
    await act(async () => { responder(new Response('{"pantalla":"todos"}')); await vi.advanceTimersByTimeAsync(10) })
    expect(result.current.variante).toBe('clasica')
  })

  it('si ya tocó algo en la clásica se queda en ella: la pantalla no se cambia bajo el dedo', async () => {
    dice('todos')
    const { result } = renderHook(() => usePantallaDeNuevaRonda())
    document.body.click()
    await waitFor(() => expect(result.current.decidida).toBe(true))
    expect(result.current.variante).toBe('clasica')
    // La próxima vez parte esperando la nueva.
    const otra = renderHook(() => usePantallaDeNuevaRonda())
    expect(otra.result.current.esperando).toBe(true)
    document.body.click()
    await waitFor(() => expect(otra.result.current).toEqual({ variante: 'dos-pasos', decidida: true, esperando: false }))
  })

  it('si se apaga, el teléfono lo olvida', async () => {
    localStorage.setItem('gp_nueva_ronda_pantalla', 'dos-pasos')
    dice('apagado')
    const { result } = renderHook(() => usePantallaDeNuevaRonda())
    await waitFor(() => expect(result.current).toEqual({ variante: 'clasica', decidida: true, esperando: false }))
    expect(renderHook(() => usePantallaDeNuevaRonda()).result.current.esperando).toBe(false)
  })

  it('con el token vencido renueva la sesión y pregunta otra vez, una sola', async () => {
    red.mockResolvedValueOnce(new Response('{"pantalla":"apagado"}', { status: 401 })).mockResolvedValueOnce(new Response('{"pantalla":"todos"}'))
    const { result } = renderHook(() => usePantallaDeNuevaRonda())
    await waitFor(() => expect(result.current.variante).toBe('dos-pasos'))
    expect(sesion.getSession).toHaveBeenCalledTimes(1)
    expect(red).toHaveBeenCalledTimes(2)
  })

  it('sin sesión tampoco pregunta de más: queda la clásica', async () => {
    red.mockImplementation(async () => new Response('{"pantalla":"apagado"}', { status: 401 }))
    const { result } = renderHook(() => usePantallaDeNuevaRonda())
    await waitFor(() => expect(result.current.decidida).toBe(true))
    expect(result.current.variante).toBe('clasica')
    expect(red).toHaveBeenCalledTimes(2)
  })

  it('una vez decidida no cambia: ni por la URL, ni por el interruptor, ni vuelve a preguntar', async () => {
    dice('todos')
    const { result, rerender } = renderHook(() => usePantallaDeNuevaRonda())
    await waitFor(() => expect(result.current.variante).toBe('dos-pasos'))
    dice('apagado')
    window.history.replaceState(null, '', '/ronda-libre/nueva?pantalla=clasica')
    rerender()
    await asentar()
    expect(result.current.variante).toBe('dos-pasos')
    expect(red).toHaveBeenCalledTimes(1)
  })

  it('`?pantalla=` es el de la apertura, no el que haya cuando llega la respuesta', async () => {
    window.history.replaceState(null, '', '/ronda-libre/nueva?pantalla=dos-pasos')
    dice('a_pedido')
    const { result } = renderHook(() => usePantallaDeNuevaRonda())
    window.history.replaceState(null, '', '/ronda-libre/nueva')
    await waitFor(() => expect(result.current.variante).toBe('dos-pasos'))
  })
})
