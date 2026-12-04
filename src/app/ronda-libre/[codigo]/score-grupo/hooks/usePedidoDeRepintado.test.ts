import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, beforeEach } from 'vitest'
import { usePedidoDeRepintado } from './usePedidoDeRepintado'
import { marcarPendientes, saveGroupScores } from '@/lib/ronda/score-storage'

const COD = 'PEDIDO1'

beforeEach(() => { localStorage.clear() })

describe('usePedidoDeRepintado.alLlegar', () => {
  it("'vuelta': pinta borrando el respaldo, aunque lo anotado cambie", () => {
    const { result } = renderHook(() => usePedidoDeRepintado(COD))
    act(() => result.current.pedir('vuelta'))
    const lectura = result.current.alSalir()
    saveGroupScores(COD, { j1: { 1: 4 } })
    expect(result.current.alLlegar(lectura)).toBe('pintar_sin_respaldo')
  })

  it("'tardios' sin cambios durante la lectura: pinta y el respaldo se queda", () => {
    const { result } = renderHook(() => usePedidoDeRepintado(COD))
    saveGroupScores(COD, { j1: { 1: 4 } })
    act(() => result.current.pedir('tardios'))
    expect(result.current.alLlegar(result.current.alSalir())).toBe('pintar')
  })

  it("'tardios' con lo anotado cambiando en cada lectura: relee hasta 3 veces seguidas y después pinta igual", () => {
    const { result } = renderHook(() => usePedidoDeRepintado(COD))
    act(() => result.current.pedir('tardios'))
    const pasos: string[] = []
    for (let i = 0; i < 4; i++) {
      const lectura = result.current.alSalir()
      marcarPendientes(COD, 'j1', { [i + 1]: 4 })
      pasos.push(result.current.alLlegar(lectura))
    }
    expect(pasos).toEqual(['releer', 'releer', 'releer', 'pintar'])
    // Atendido, el contador vuelve a cero.
    act(() => result.current.atendido())
    act(() => result.current.pedir('tardios'))
    const lectura = result.current.alSalir()
    marcarPendientes(COD, 'j1', { 9: 4 })
    expect(result.current.alLlegar(lectura)).toBe('releer')
  })

  it("el pedido 'tardios' llegó con la lectura en vuelo (sin firma al salir): relee", () => {
    const { result } = renderHook(() => usePedidoDeRepintado(COD))
    const lectura = result.current.alSalir()
    act(() => result.current.pedir('tardios'))
    expect(result.current.alLlegar(lectura)).toBe('releer')
  })
})
