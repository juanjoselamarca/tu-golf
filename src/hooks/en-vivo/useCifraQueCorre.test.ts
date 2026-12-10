import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useCifraQueCorre } from './useCifraQueCorre'

function movimiento(reducido: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reducido && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('useCifraQueCorre', () => {
  it('al abrir muestra el valor tal cual', () => {
    movimiento(false)
    const { result } = renderHook(() => useCifraQueCorre(44, { desde: null, animar: false, version: 0 }))
    expect(result.current).toBe(44)
  })

  it('una jugada: arranca en el valor viejo y termina exacto en el nuevo', async () => {
    movimiento(false)
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    const r = renderHook((p) => useCifraQueCorre(p.hasta, p), { initialProps: { hasta: 21, desde: null as number | null, animar: false, version: 0 } })
    r.rerender({ hasta: 29, desde: 21, animar: true, version: 1 })
    expect(r.result.current).toBe(21)
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(r.result.current).toBeGreaterThan(21)
    expect(r.result.current).toBeLessThan(29)
    await act(async () => { vi.advanceTimersByTime(1200) })
    expect(r.result.current).toBe(29)
  })

  it('corrección del comité (animar false): salta al valor nuevo sin correr', () => {
    movimiento(false)
    const r = renderHook((p) => useCifraQueCorre(p.hasta, p), { initialProps: { hasta: 16, desde: null as number | null, animar: false, version: 0 } })
    r.rerender({ hasta: 21, desde: 16, animar: false, version: 1 })
    expect(r.result.current).toBe(21)
  })

  it('movimiento reducido: salta al valor nuevo', () => {
    movimiento(true)
    const r = renderHook((p) => useCifraQueCorre(p.hasta, p), { initialProps: { hasta: 21, desde: null as number | null, animar: false, version: 0 } })
    r.rerender({ hasta: 29, desde: 21, animar: true, version: 1 })
    expect(r.result.current).toBe(29)
  })
})
