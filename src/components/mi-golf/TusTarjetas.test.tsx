import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TusTarjetas } from './TusTarjetas'

afterEach(cleanup)

describe('Tus tarjetas (Mi Golf)', () => {
  it('sin tarjetas no ocupa espacio', () => {
    const { container } = render(<TusTarjetas tarjetas={[]} />)
    expect(container.innerHTML).toBe('')
  })

  it('el anotador del Ryder ve también el Padre-Hijo, cada una con su link al scorer', () => {
    render(<TusTarjetas tarjetas={[
      { rondaId: 'r1', codigo: 'RY01', cancha: 'Los Leones', torneo: { slug: 'ryder', nombre: 'Ryder LB', grupo: 'Match 2' } },
      { rondaId: 'r2', codigo: 'PH01', cancha: 'Los Leones', torneo: { slug: 'ph', nombre: 'Padre-Hijo', grupo: 'Salida 4' } },
      { rondaId: 'r3', codigo: 'LIB1', cancha: 'Sport Francés', torneo: null },
    ]} />)
    const links = screen.getAllByRole('link')
    expect(links.map(l => l.getAttribute('href'))).toEqual(['/ronda-libre/RY01/score-grupo', '/ronda-libre/PH01/score-grupo', '/ronda-libre/LIB1/score-grupo'])
    expect(links[0].textContent).toContain('Ryder LB')
    expect(links[0].textContent).toContain('Match 2')
    expect(links[2].textContent).toContain('Sport Francés')
    expect(links[2].textContent).toContain('Ronda libre')
  })
})

describe('Tus tarjetas: superficie del tema (claro y oscuro), no el --bg-card heredado', () => {
  it('la fila usa el token de superficie de Mi Golf', async () => {
    const { BG_SOFT } = await import('./competencia-tokens')
    render(<TusTarjetas tarjetas={[{ rondaId: 'r1', codigo: 'RY01', cancha: null, torneo: null }]} />)
    const fila = screen.getByRole('link')
    expect(fila.getAttribute('style')).toContain(BG_SOFT)
    expect(fila.getAttribute('style')).not.toContain('--bg-card')
  })
})
