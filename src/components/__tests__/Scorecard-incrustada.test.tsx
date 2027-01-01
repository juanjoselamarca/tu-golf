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

/** Anchos de las cajas de los símbolos de score (los div con ancho y alto iguales). */
function cajasDeSimbolo(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('div'))
    .filter((d) => d.style.width !== '' && d.style.width === d.style.height && d.style.width.endsWith('px'))
    .map((d) => d.style.width)
}

describe('Scorecard incrustada', () => {
  it('sin la prop: encabezado con el club y conteo propio, como siempre', () => {
    render(<Scorecard {...base} />)
    expect(screen.getByText('C.G. Los Leones')).toBeTruthy()
    expect(screen.getByText('Eagles')).toBeTruthy()
  })

  // Lo que protege a las pantallas de torneo en vivo: sin la prop, la tabla móvil sigue a
  // 10 px con filas de 22 y el símbolo chico (caja 22).
  it('sin la prop: cabecera móvil a 10 px, filas de 22 px y símbolo chico', () => {
    const { container } = render(<Scorecard {...base} />)
    const cabecera = Array.from(container.querySelectorAll('span')).filter((s) => s.textContent === 'OUT' && s.style.fontSize === '10px')
    expect(cabecera.length).toBeGreaterThan(0)
    const fila = cabecera[0].parentElement?.parentElement as HTMLElement
    expect(fila.style.minHeight).toBe('22px')
    expect(cajasDeSimbolo(container)).toContain('22px')
    expect(cajasDeSimbolo(container)).not.toContain('24px')
  })

  it('con rótulos y datos extendidos: las filas de yardas e índice también llevan la columna del rótulo', () => {
    const { container } = render(<Scorecard {...base} rotulos showExtendedInfo />)
    const filas = Array.from(container.querySelectorAll<HTMLElement>('div')).filter(d => d.style.gridTemplateColumns.startsWith('40px'))
    expect(filas.length).toBeGreaterThanOrEqual(5)
    // Rótulo, nueve hoyos y total.
    for (const fila of filas) expect(fila.children).toHaveLength(11)
  })

  it('incrustada: el símbolo a 13 px en caja de 24 (el doble bogey, 28 px, cabe a 360 px)', () => {
    const { container } = render(<Scorecard {...base} incrustada />)
    const cajas = cajasDeSimbolo(container)
    expect(cajas).toContain('24px')
    expect(cajas).toContain('28px') // doble bogey: 24 + 2 × 2
    expect(cajas.every((c) => parseInt(c, 10) <= 28)).toBe(true)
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
