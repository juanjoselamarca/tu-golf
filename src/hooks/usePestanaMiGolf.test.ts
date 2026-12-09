import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePestanaMiGolf } from './usePestanaMiGolf'
import { pestanaDeParam } from '@/lib/mi-golf/pestanas'

// Como Next: los parámetros de la URL actual (Next sincroniza `replaceState` con ellos).
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))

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

  it('desde ?tab=torneos, navegar a Mi Golf sin tab vuelve al Resumen', () => {
    window.history.replaceState(null, '', '/dashboard?tab=torneos')
    const { result, rerender } = renderHook(({ inicial }) => usePestanaMiGolf(inicial), { initialProps: { inicial: 'torneos' as const } as { inicial: 'torneos' | 'resumen' } })
    expect(result.current.activa).toBe('torneos')
    window.history.pushState(null, '', '/dashboard')
    rerender({ inicial: 'resumen' })
    expect(result.current.activa).toBe('resumen')
  })

  it('tras cambiar de pestaña con un toque, el enlace a Mi Golf (sin tab) igual vuelve al Resumen', () => {
    window.history.replaceState(null, '', '/dashboard')
    const { result, rerender } = renderHook(() => usePestanaMiGolf('resumen'))
    act(() => result.current.cambiar('torneos'))
    rerender()
    expect(result.current.activa).toBe('torneos')
    window.history.pushState(null, '', '/dashboard')
    rerender()
    expect(result.current.activa).toBe('resumen')
  })

  it('al montar manda la URL: ?tab=rondas con inicial en resumen abre Rondas', () => {
    window.history.replaceState(null, '', '/dashboard?tab=rondas')
    const { result } = renderHook(() => usePestanaMiGolf('resumen'))
    expect(result.current.activa).toBe('rondas')
  })
})
