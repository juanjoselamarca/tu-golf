import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useVerLaPropuesta } from './useVerLaPropuesta'

describe('useVerLaPropuesta', () => {
  it('abre y cierra', () => {
    const { result } = renderHook(() => useVerLaPropuesta(true))
    expect(result.current.ver).toBe(false)
    act(() => result.current.abrir())
    expect(result.current.ver).toBe(true)
    act(() => result.current.cerrar())
    expect(result.current.ver).toBe(false)
  })

  it('si la propuesta se va con la pantalla abierta, al volver la propuesta la pantalla no reaparece', () => {
    const { result, rerender } = renderHook(({ hay }) => useVerLaPropuesta(hay), { initialProps: { hay: true } })
    act(() => result.current.abrir())
    expect(result.current.ver).toBe(true)
    rerender({ hay: false })
    expect(result.current.ver).toBe(false)
    rerender({ hay: true })
    expect(result.current.ver).toBe(false)
  })
})
