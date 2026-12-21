import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GwiDeLaCopa } from '@/golf/stats/gwi-copa'
import { GwiCaraACara } from './GwiCaraACara'
import { LADOS } from './__fixtures__/copa-del-mockup'

const gwi = (A: number, B: number): GwiDeLaCopa => ({ probA: A / 100, probB: B / 100, A, B, empate: 100 - A - B, decidida: null, puntosPorJugar: 4 })
const cifra = (lado: 'A' | 'B') => Number(screen.getByTestId(`gwi-cifra-${lado}`).textContent!.replace(/\D/g, ''))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('GwiCaraACara', () => {
  it('una jugada: la cifra del panel corre (pasa por un valor intermedio) y termina exacta', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    const r = render(<GwiCaraACara gwi={gwi(21, 56)} anterior={null} lados={LADOS} version={0} corre={false} />)
    expect(cifra('A')).toBe(21)
    r.rerender(<GwiCaraACara gwi={gwi(33, 44)} anterior={gwi(21, 56)} lados={LADOS} version={1} corre />)
    expect(cifra('A')).toBe(21)
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(cifra('A')).toBeGreaterThan(21)
    expect(cifra('A')).toBeLessThan(33)
    expect(cifra('B')).toBeLessThan(56)
    expect(cifra('B')).toBeGreaterThan(44)
    expect(screen.getByTestId('gwi-panel-A').getAttribute('aria-label')).toContain('33 %')
    await act(async () => { vi.advanceTimersByTime(1200) })
    expect(cifra('A')).toBe(33)
    expect(cifra('B')).toBe(44)
  })

  it('una corrección (sin animar): la cifra salta al valor nuevo', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    const r = render(<GwiCaraACara gwi={gwi(21, 56)} anterior={null} lados={LADOS} version={0} corre={false} />)
    r.rerender(<GwiCaraACara gwi={gwi(33, 44)} anterior={gwi(21, 56)} lados={LADOS} version={1} corre={false} />)
    expect(cifra('A')).toBe(33)
  })

  it('la flecha va a 10 px de la cifra (con el latido a 1,12 a 6 px quedaban pegadas)', () => {
    render(<GwiCaraACara gwi={gwi(33, 44)} anterior={gwi(21, 56)} lados={LADOS} version={1} corre={false} />)
    expect(screen.getByTestId('gwi-cifra-y-flecha-A').style.gap).toBe('10px')
    expect(screen.getByTestId('gwi-cifra-y-flecha-B').style.gap).toBe('10px')
  })
})
