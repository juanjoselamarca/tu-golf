import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TournamentResults } from '../TournamentResults'
import type { TournamentResultados } from '../../types'

afterEach(cleanup)

const base: TournamentResultados = {
  gross: [], neto: [], avgField: 0, totalEagles: 0, totalBirdies: 0,
}

describe('TournamentResults — empates', () => {
  it('podio de parejas con dos equipos empatados: dos "T1", sin "1°" y sin claves React duplicadas', () => {
    const errores = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<TournamentResults resultados={{ ...base, teamPodium: [
      { pos: 1, etiqueta: 'T1', name: 'Águilas', members: 'Juan / Pedro', score: '-3' },
      { pos: 1, etiqueta: 'T1', name: 'Cóndores', members: 'Ana / Luis', score: '-3' },
      { pos: 3, etiqueta: '3', name: 'Halcones', members: '', score: 'E' },
    ] }} />)
    expect(screen.getAllByText('T1')).toHaveLength(2)
    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.queryByText(/1°/)).toBeNull()
    expect(errores.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false)
    errores.mockRestore()
  })

  it('tres empatados en el primer lugar: salen los tres, todos con la tarjeta de ganador', () => {
    render(<TournamentResults resultados={{
      ...base,
      gross: ['Ana', 'Eva', 'Zoe'].map((name) => ({ name, score: 72, etiqueta: 'T1' })),
      neto: [{ name: 'Leo', score: 68, etiqueta: '1' }, { name: 'Ana', score: 70, etiqueta: '2' }],
    }} />)
    expect(screen.getAllByText('T1 Gross')).toHaveLength(3)
    expect(screen.getAllByTestId('resultado-ganador').map((x) => x.children[1].textContent)).toEqual(['Ana', 'Eva', 'Zoe', 'Leo'])
    expect(screen.getByText('2° Neto')).toBeTruthy()
    expect(screen.queryByText('2° Gross')).toBeNull()
  })
})
