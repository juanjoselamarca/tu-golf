import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePestanaMiGolf } from './usePestanaMiGolf'
import { pestanaDeParam } from '@/lib/mi-golf/pestanas'

describe('pestanaDeParam', () => {
  it('reconoce las tres pestañas y todo lo demás es el Resumen', () => {
    expect(pestanaDeParam('rondas')).toBe('rondas')
    expect(pestanaDeParam('torneos')).toBe('torneos')
    expect(pestanaDeParam('resumen')).toBe('resumen')
    expect(pestanaDeParam(undefined)).toBe('resumen')
    expect(pestanaDeParam('competencia')).toBe('resumen')
    expect(pestanaDeParam(['torneos', 'rondas'])).toBe('torneos')
  })
})

describe('usePestanaMiGolf', () => {
  beforeEach(() => window.history.replaceState(null, '', '/dashboard?x=1'))

  it('cambia la pestaña y la deja en la URL sin perder otros parámetros', () => {
    const { result } = renderHook(() => usePestanaMiGolf('resumen'))
    act(() => result.current.cambiar('rondas'))
    expect(result.current.activa).toBe('rondas')
    expect(window.location.search).toBe('?x=1&tab=rondas')
  })

  it('volver al Resumen quita el parámetro', () => {
    const { result } = renderHook(() => usePestanaMiGolf('torneos'))
    act(() => result.current.cambiar('resumen'))
    expect(result.current.activa).toBe('resumen')
    expect(window.location.search).toBe('?x=1')
  })
})
