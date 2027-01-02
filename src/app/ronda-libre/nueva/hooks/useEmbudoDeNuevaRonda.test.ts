// @vitest-environment jsdom
import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// `trackEvent` es el real: lo que se corta es la red (el insert).
const m = vi.hoisted(() => ({ insert: vi.fn(), createClient: vi.fn(), captureError: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ createClient: m.createClient }))
vi.mock('@/lib/error-tracking', () => ({ captureError: m.captureError }))

import { isUuid } from '@/lib/uuid'
import { useEmbudoDeNuevaRonda } from './useEmbudoDeNuevaRonda'

type Props = Parameters<typeof useEmbudoDeNuevaRonda>[0]
const props = (over: Partial<Props> = {}): Props => ({
  userId: 'u1', variante: 'clasica', enPaso2: false, lista: true, tieneRecientes: false, hayCancha: false, hayOtroJugador: false, ...over,
})
const montar = (p: Props) => renderHook((x: Props) => useEmbudoDeNuevaRonda(x), { initialProps: p })
const enviados = () => m.insert.mock.calls.map(([fila]) => fila)
const nombres = () => enviados().map(f => f.event_type)

beforeEach(() => {
  vi.useFakeTimers()
  m.insert.mockReset().mockResolvedValue({ error: null })
  m.createClient.mockReset().mockReturnValue({ from: () => ({ insert: m.insert }) })
  m.captureError.mockReset()
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('useEmbudoDeNuevaRonda', () => {
  it('una visita completa: cada evento una vez, con el mismo visita_id y sus segundos', () => {
    const { result, rerender } = montar(props({ lista: false, userId: null }))
    vi.advanceTimersByTime(3000)
    rerender(props({ lista: false, userId: null }))
    rerender(props({ tieneRecientes: true }))
    vi.advanceTimersByTime(8000)
    rerender(props({ tieneRecientes: true, hayCancha: true }))
    vi.advanceTimersByTime(7000)
    rerender(props({ tieneRecientes: true, hayCancha: true, hayOtroJugador: true }))
    rerender(props({ tieneRecientes: true }))
    rerender(props({ tieneRecientes: true, hayCancha: true, hayOtroJugador: true }))
    vi.advanceTimersByTime(5000)

    const { visita_id, segundos_desde_abrir } = result.current.datosDelEmbudo()
    expect(isUuid(visita_id)).toBe(true)
    expect(segundos_desde_abrir).toBe(20)
    expect(enviados().map(f => [f.user_id, f.event_type, f.event_data])).toEqual([
      ['u1', 'nueva_ronda_abierta', { visita_id, variante: 'clasica', tiene_recientes: true, segundos_de_carga: 3 }],
      ['u1', 'nueva_ronda_cancha_elegida', { visita_id, precargada: false, segundos: 8 }],
      ['u1', 'nueva_ronda_jugador_agregado', { visita_id, segundos: 15 }],
    ])
  })

  it('cancha que puso la pantalla: precargada true', () => {
    const { result, rerender } = montar(props())
    result.current.marcarCanchaPrecargada()
    rerender(props({ hayCancha: true }))
    expect(enviados()[1].event_data).toMatchObject({ precargada: true, segundos: 0 })
  })

  it('StrictMode (doble montaje) no repite eventos', () => {
    renderHook(() => useEmbudoDeNuevaRonda(props({ hayCancha: true })), { wrapper: StrictMode })
    expect(nombres()).toEqual(['nueva_ronda_abierta', 'nueva_ronda_cancha_elegida'])
  })

  it('otro montaje es otra visita', () => {
    montar(props()).unmount()
    montar(props())
    const [a, b] = enviados().map(f => f.event_data.visita_id)
    expect(nombres()).toEqual(['nueva_ronda_abierta', 'nueva_ronda_abierta'])
    expect(a).not.toBe(b)
  })

  it('sin usuario no registra nada', () => {
    const { rerender } = montar(props({ userId: null }))
    rerender(props({ userId: null, hayCancha: true, hayOtroJugador: true }))
    expect(m.insert).not.toHaveBeenCalled()
  })

  it('si el usuario se conoce tarde, salen con los segundos de cuando pasaron', () => {
    const { rerender } = montar(props({ userId: null }))
    vi.advanceTimersByTime(3000)
    rerender(props({ userId: null, hayCancha: true }))
    vi.advanceTimersByTime(9000)
    rerender(props({ hayCancha: true }))
    expect(nombres()).toEqual(['nueva_ronda_abierta', 'nueva_ronda_cancha_elegida'])
    expect(enviados()[1].event_data.segundos).toBe(3)
  })

  it('un fallo de red no rompe nada ni reintenta', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    m.insert.mockRejectedValue(new TypeError('Failed to fetch'))
    const { result, rerender } = montar(props())
    await vi.advanceTimersByTimeAsync(0)
    rerender(props({ hayCancha: true }))
    await vi.advanceTimersByTimeAsync(0)
    expect(m.insert).toHaveBeenCalledTimes(2)
    expect(result.current.datosDelEmbudo().segundos_desde_abrir).toBe(0)
  })

  it('una red que no responde nunca no frena: los pasos siguen saliendo', () => {
    m.insert.mockReturnValue(new Promise(() => {}))
    const { rerender } = montar(props())
    rerender(props({ hayCancha: true }))
    expect(m.insert).toHaveBeenCalledTimes(2)
  })

  it('si el cliente de datos lanza, la pantalla no se entera', () => {
    m.createClient.mockImplementation(() => { throw new Error('sin config') })
    expect(() => montar(props())).not.toThrow()
    expect(m.captureError).toHaveBeenCalledTimes(1)
  })
})
