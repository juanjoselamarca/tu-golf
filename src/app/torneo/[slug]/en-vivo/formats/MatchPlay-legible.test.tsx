import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { LiveMatch, LivePlayer } from '../types'
import MatchPlayHeadToHead from './MatchPlayHeadToHead'
import MatchPlayBracket from './MatchPlayBracket'

// Vista del espectador de un torneo match play (sin copa): se lee al sol en el teléfono.
// DESIGN.md §4: piso absoluto de 13 px. Oro como texto = `--brand-on-bg` (el `--brand-gold`
// sobre fondo claro no llega a 4.5:1).

const jugador = (id: string, name: string): LivePlayer => ({
  id, name, scores_per_hole: [], gross_total: 0, vs_par: 0, thru: 0,
})
const a = jugador('a', 'Agustín Pérez')
const b = jugador('b', 'Cristián Ross')
const c = jugador('c', 'Tomás Soto')

const matches: LiveMatch[] = [
  { id: 'm1', player_a: a, player_b: b, status: 'in_progress', result: '2 UP', current_hole: 6 },
  { id: 'm2', player_a: a, player_b: c, status: 'completed', result: '3&2' },
  { id: 'm3', player_a: b, player_b: c, status: 'pending' },
]

function textoBajoElPiso(container: HTMLElement): string[] {
  const malos: string[] = []
  container.querySelectorAll<HTMLElement>('[style]').forEach(el => {
    const px = parseFloat(el.style.fontSize)
    if (!Number.isNaN(px) && px < 13) malos.push(`${px}px «${el.textContent?.slice(0, 30)}»`)
    // DESIGN.md §4: mayúsculas solo en una etiqueta por pantalla; nunca nombres de jugadores ni una por ronda.
    if (el.style.textTransform === 'uppercase') malos.push(`uppercase «${el.textContent?.slice(0, 30)}»`)
  })
  return malos
}

function oroComoTexto(container: HTMLElement): string[] {
  const malos: string[] = []
  container.querySelectorAll<HTMLElement>('[style]').forEach(el => {
    if (el.style.color.includes('--brand-gold')) malos.push(`«${el.textContent?.slice(0, 30)}»`)
  })
  return malos
}

describe('match play en vivo: legible al sol', () => {
  it('cara a cara: nada bajo 13 px y el estado en vivo no usa oro sin contraste', () => {
    const { container } = render(<MatchPlayHeadToHead matches={matches} />)
    expect(screen.getByText('2 UP')).toBeTruthy()
    expect(textoBajoElPiso(container)).toEqual([])
    expect(oroComoTexto(container)).toEqual([])
    expect(screen.getByText('2 UP').style.color).toBe('var(--brand-on-bg)')
    // El tinte sobre el que va el oro: a 0.16 el contraste compositado en claro cae a 4.4:1 (bajo AA).
    expect(screen.getByText('2 UP').style.background).toBe('rgba(196, 153, 42, 0.1)')
  })

  it('llave de eliminación (con el detalle abierto): nada bajo 13 px ni oro sin contraste', () => {
    const { container } = render(<MatchPlayBracket matches={matches} bracketMode="single_elimination" />)
    fireEvent.click(screen.getAllByRole('button')[0])
    expect(textoBajoElPiso(container)).toEqual([])
    expect(oroComoTexto(container)).toEqual([])
  })

  it('todos contra todos: el resultado cerrado va en --brand-on-bg y nada bajo 13 px', () => {
    const { container } = render(<MatchPlayBracket matches={matches} bracketMode="round_robin" />)
    expect(textoBajoElPiso(container)).toEqual([])
    expect(oroComoTexto(container)).toEqual([])
    expect(screen.getAllByText('3&2')[0].style.color).toBe('var(--brand-on-bg)')
  })
})
