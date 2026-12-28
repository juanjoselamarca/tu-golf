// Sin hándicap se compite solo en gross (Juanjo, 28-dic-2026): tabla en vivo del torneo.
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import IndividualLeaderboard from './IndividualLeaderboard'

const base = { scores_per_hole: [4], gross_total: 4, vs_par: 0, thru: 1, clave_empate: '0#0' }
const ana = { ...base, id: 'p1', name: 'Ana', handicap_index: 12, net_total: 3 }
const beto = { ...base, id: 'p2', name: 'Beto', gross_total: 5, sin_indice: true as const, clave_empate: null }
const texto = (modo: 'neto' | 'gross', players: Parameters<typeof IndividualLeaderboard>[0]['players']) =>
  render(<IndividualLeaderboard players={players} format="stroke_play" modo={modo} holeCount={9} />).container.textContent ?? ''

describe('IndividualLeaderboard en vivo — jugador sin índice', () => {
  it('neto: su HCP es un guion «Sin índice», nunca un 0', () => {
    const t = texto('neto', [ana, beto])
    expect(t).toContain('Sin índice')
    expect(t).not.toMatch(/HCP 0|S\/Ind/)
  })

  it('gross: ni guion ni «Sin índice»; si nadie tiene hándicap, no hay columna', () => {
    expect(texto('gross', [{ ...beto, clave_empate: '1#0' }])).not.toMatch(/Sin índice|HCP/)
  })

  it('un hándicap 0 se ve 0 en neto', () => {
    const t = texto('neto', [{ ...ana, handicap_index: 0, net_total: 4 }])
    expect(t).not.toContain('Sin índice')
    expect(screen.getByText('HCP Cancha')).toBeTruthy()
  })
})
