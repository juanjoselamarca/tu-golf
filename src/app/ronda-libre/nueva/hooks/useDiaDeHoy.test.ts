// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))

import { useFormularioDeRonda } from './useFormularioDeRonda'

const NOCHE = new Date(2027, 0, 2, 23, 58)
const MANANA = new Date(2027, 0, 3, 8, 0)
const volver = () => act(() => { document.dispatchEvent(new Event('visibilitychange')) })

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOCHE) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('la fecha de la ronda al pasar la medianoche', () => {
  it('sin tocarla, al volver a la app al otro día la ronda es de ese día', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    expect(result.current.fecha).toBe('2027-01-02')
    vi.setSystemTime(MANANA)
    volver()
    expect(result.current.fecha).toBe('2027-01-03')
  })

  it('con la pantalla a la vista no cambia sola: la ronda de las 23:58 es de ese día', () => {
    const { result, rerender } = renderHook(() => useFormularioDeRonda())
    vi.setSystemTime(new Date(2027, 0, 3, 0, 1))
    rerender()
    expect(result.current.fecha).toBe('2027-01-02')
  })

  it('la que se eligió a mano queda', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.setFecha('2027-01-01'))
    vi.setSystemTime(MANANA)
    volver()
    expect(result.current.fecha).toBe('2027-01-01')
  })
})
