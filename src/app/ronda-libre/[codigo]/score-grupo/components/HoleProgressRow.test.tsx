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

describe('HoleProgressRow: una vuelta de 9 va a lo ancho (todos los scorers)', () => {
  it('un botón por hoyo de ≥44 px con su número, el actual marcado y los anotados rellenos', () => {
    render(<HoleProgressRow {...base} setCurrentHole={() => {}} />)
    const hoyos = screen.getAllByRole('button')
    expect(hoyos).toHaveLength(9)
    for (const b of hoyos) expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    expect(screen.getByRole('button', { name: 'Hoyo 3' }).getAttribute('aria-current')).toBe('step')
    const anotado = screen.getByRole('button', { name: 'Hoyo 1, anotado' }).children[0] as HTMLElement
    const porJugar = screen.getByRole('button', { name: 'Hoyo 7' }).children[0] as HTMLElement
    expect(anotado.textContent).toBe('1')
    expect(anotado.style.background).not.toBe(porJugar.style.background)
    expect(screen.getByRole('button', { name: 'Hoyo 4, con golpe de ventaja' })).toBeTruthy()
  })

  it('anotado no es solo color: la barra al pie de la casilla, solo en los hoyos anotados (Fable 10-dic P2)', () => {
    render(<HoleProgressRow {...base} setCurrentHole={() => {}} />)
    for (const b of screen.getAllByRole('button')) {
      const anotado = Number(b.getAttribute('data-hoyo')) < 3
      expect(b.querySelector('[data-testid="marca-hoyo-anotado"]') !== null).toBe(anotado)
    }
  })

  it('la casilla mide 44 px de alto y los botones se tocan sin hueco entre ellos (A2)', () => {
    const { container } = render(<HoleProgressRow {...base} setCurrentHole={() => {}} />)
    const fila = container.firstElementChild as HTMLElement
    expect(fila.style.gap).toBe('')
    for (const b of screen.getAllByRole('button')) {
      // El número va dentro de la casilla: el botón no suma alto encima (inbox 10-dic, cuatro jugadores sin scroll).
      const casilla = b.children[0] as HTMLElement
      expect(parseInt(casilla.style.height, 10)).toBeGreaterThanOrEqual(44)
      expect(casilla.textContent).toContain(b.getAttribute('data-hoyo'))
      expect(parseInt(b.style.minHeight, 10)).toBe(44)
      expect(b.style.padding).toBe('0px 3px')
    }
  })

  it('tocar un hoyo lo elige', () => {
    const set = vi.fn()
    render(<HoleProgressRow {...base} setCurrentHole={set} />)
    fireEvent.click(screen.getByRole('button', { name: 'Hoyo 7' }))
    expect(set).toHaveBeenCalledWith(7)
  })

  it('18 hoyos: la tira compacta que se desliza (sin botones)', () => {
    render(<HoleProgressRow {...base} ordenHoyos={Array.from({ length: 18 }, (_, i) => i + 1)} setCurrentHole={() => {}} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('18 hoyos: la misma barra de anotado que la vuelta de 9, sin ✓', () => {
    const { container } = render(<HoleProgressRow {...base} ordenHoyos={Array.from({ length: 18 }, (_, i) => i + 1)} setCurrentHole={() => {}} />)
    expect(screen.getAllByTestId('marca-hoyo-anotado')).toHaveLength(2)
    expect(container.textContent).not.toContain('✓')
  })
  it('18 hoyos: el número del activo y el de los anotados en el mismo tono de texto (--brand-on-bg), igual que la de 9 (Fable 10-dic P2)', () => {
    const { container } = render(<HoleProgressRow {...base} ordenHoyos={Array.from({ length: 18 }, (_, i) => i + 1)} setCurrentHole={() => {}} />)
    const numero = (h: number) => (container.querySelector(`[data-hoyo="${h}"]`) as HTMLElement).children[0] as HTMLElement
    expect(numero(3).style.color).toBe('var(--brand-on-bg)') // activo
    expect(numero(1).style.color).toBe('var(--brand-on-bg)') // anotado
    expect(numero(7).style.color).toBe(SCORER_THEME.textMuted)
  })

  it('18 hoyos: el punto de golpe de ventaja en el hoyo que lo lleva, y solo ahí', () => {
    const { container } = render(<HoleProgressRow {...base} ordenHoyos={Array.from({ length: 18 }, (_, i) => i + 1)} setCurrentHole={() => {}} />)
    const conPunto = [...container.querySelectorAll('[data-hoyo]')].filter(el => el.children.length === 3).map(el => el.getAttribute('data-hoyo'))
    expect(conPunto).toEqual(['4'])
  })
})
