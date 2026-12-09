/**
 * Scorecard `incrustada` (última ronda de Mi Golf): sin encabezado ni conteo propio (la
 * tarjeta que la contiene ya los muestra) y en móvil la tabla a 13 px. Sin la prop, igual
 * que siempre (las demás pantallas no cambian).
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import Scorecard from '../Scorecard'
import { FranjaDeConteo } from '../scorecard/ScorecardStats'

const PARES = [4, 4, 4, 3, 5, 4, 3, 5, 4]
const holes = PARES.map((par, i) => ({ numero: i + 1, par, stroke_index: i + 1 }))
const scores: Record<string, number> = Object.fromEntries([3, 7, 5, 4, 5, 5, 3, 7, 6].map((s, i) => [String(i + 1), s]))

const base = { holes, scores, courseHandicap: 0, modo: 'gross' as const, formato: 'stroke_play' as const, courseName: 'C.G. Los Leones' }

describe('Scorecard incrustada', () => {
  it('sin la prop: encabezado con el club y conteo propio, como siempre', () => {
    render(<Scorecard {...base} />)
    expect(screen.getByText('C.G. Los Leones')).toBeTruthy()
    expect(screen.getByText('Eagles')).toBeTruthy()
  })

  it('incrustada: sin encabezado ni conteo; hoyo y par a 13 px', () => {
    const { container } = render(<Scorecard {...base} incrustada />)
    expect(screen.queryByText('C.G. Los Leones')).toBeNull()
    expect(screen.queryByText('Eagles')).toBeNull()
    const tamanos = Array.from(container.querySelectorAll('span'))
      .filter((s) => s.textContent === '1' || s.textContent === 'OUT')
      .map((s) => s.style.fontSize)
    expect(tamanos.length).toBeGreaterThan(0)
    for (const t of tamanos) expect(parseInt(t, 10)).toBeGreaterThanOrEqual(13)
  })
})

describe('FranjaDeConteo legible', () => {
  it('a 14 px, números en el color de texto', () => {
    const { container } = render(<FranjaDeConteo conteo={{ eagles: 0, birdies: 2, pars: 4, bogeys: 6, doubles: 6 }} legible />)
    expect(container.textContent).toContain('2 Birdies')
    const numeros = Array.from(container.querySelectorAll('b'))
    expect(numeros).toHaveLength(5)
    for (const b of numeros) expect(b.style.color).toBe('var(--text)')
    for (const s of Array.from(container.querySelectorAll('span'))) expect(s.style.fontSize).toBe('14px')
  })
})
