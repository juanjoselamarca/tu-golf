import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import TeamLeaderboard from './TeamLeaderboard'
import type { LiveTeam } from '../types'

const jugador = (name: string) => ({ id: name, name } as unknown as LiveTeam['players'][number])
const equipo = (id: string, team_total: number, vs_par: number, thru: number): LiveTeam => ({
  id, name: id, players: [jugador(`${id} Padre`), jugador(`${id} Hijo`)],
  team_scores_per_hole: [], team_total, vs_par, thru, clave_empate: thru > 0 ? String(vs_par) : null,
})
const celdas = (fila: number) =>
  Array.from(document.querySelectorAll('tbody tr')[fila].querySelectorAll('td')).map((td) => td.textContent)

afterEach(cleanup)

describe('TeamLeaderboard del torneo en vivo — pareja sin hoyos (LB-15)', () => {
  it('una pareja que no salió muestra — en score y a par, no «0 · E»', () => {
    render(<TeamLeaderboard holeCount={9} teams={[equipo('Los A', 17, -1, 4), equipo('Los B', 0, 0, 0)]} />)
    const [, , aPar, thru] = celdas(1)
    expect(aPar).toBe('—')
    expect(thru).toBe('—')
  })

  it('una pareja jugando a par muestra E', () => {
    render(<TeamLeaderboard holeCount={9} teams={[equipo('Los A', 16, 0, 4)]} />)
    const [, , aPar] = celdas(0)
    expect(aPar).toBe('E')
  })
  it('los jugadores van bajo el nombre del equipo', () => {
    render(<TeamLeaderboard holeCount={9} teams={[equipo('Los A', 16, 0, 4)]} />)
    expect(document.querySelector('tbody [data-testid="integrantes"]')?.textContent).toBe('Los A Padre / Los A Hijo')
  })
})
