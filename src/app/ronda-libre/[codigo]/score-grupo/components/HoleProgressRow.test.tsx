import { describe, it, expect, afterEach, vi } from 'vitest'
import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { HoleProgressRow } from './HoleProgressRow'

afterEach(cleanup)

const base = {
  ordenHoyos: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  currentHole: 3,
  hoyoCompleto: (h: number) => h < 3,
  hoyoConGolpe: (h: number) => h === 4,
  progressRowRef: createRef<HTMLDivElement>(),
  theme: SCORER_THEME,
}

describe('HoleProgressRow llena (anotador de la copa)', () => {
  it('un botón por hoyo de ≥44 px, el actual marcado y los anotados con ✓', () => {
    render(<HoleProgressRow {...base} setCurrentHole={() => {}} llena />)
    const hoyos = screen.getAllByRole('button')
    expect(hoyos).toHaveLength(9)
    for (const b of hoyos) expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    expect(screen.getByRole('button', { name: 'Hoyo 3' }).getAttribute('aria-current')).toBe('step')
    expect(screen.getByRole('button', { name: 'Hoyo 1, anotado' }).textContent).toContain('✓')
    expect(screen.getByRole('button', { name: 'Hoyo 4, con golpe de ventaja' })).toBeTruthy()
  })

  it('la casilla mide 44 px de alto y los botones se tocan sin hueco entre ellos (A2)', () => {
    const { container } = render(<HoleProgressRow {...base} setCurrentHole={() => {}} llena />)
    const fila = container.firstElementChild as HTMLElement
    expect(fila.style.gap).toBe('')
    for (const b of screen.getAllByRole('button')) {
      const casilla = b.children[1] as HTMLElement
      expect(parseInt(casilla.style.height, 10)).toBeGreaterThanOrEqual(44)
      expect(b.style.padding).toBe('0px 3px')
    }
  })

  it('tocar un hoyo lo elige', () => {
    const set = vi.fn()
    render(<HoleProgressRow {...base} setCurrentHole={set} llena />)
    fireEvent.click(screen.getByRole('button', { name: 'Hoyo 7' }))
    expect(set).toHaveBeenCalledWith(7)
  })

  it('sin `llena`: la tira compacta de siempre (sin botones)', () => {
    render(<HoleProgressRow {...base} setCurrentHole={() => {}} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
