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

  it('una pareja que no salió y tiene hora: Thru dice la hora (12-dic 11:10 UTC = 08:10 en Chile)', () => {
    const conHora = { ...equipo('Los B', 0, 0, 0), salida: '2026-12-12T11:10:00Z' }
    render(<TeamLeaderboard holeCount={9} teams={[equipo('Los A', 17, -1, 4), conHora]} />)
    const fila = document.querySelectorAll('tbody tr')[1]
    const thru = fila.querySelectorAll('td')[3]
    expect(thru.querySelector('[aria-hidden]')?.textContent).toBe('08:10')
    expect(thru.querySelector('.sr-only')?.textContent).toBe('Sale a las 08:10')
  })

  it('la hora se va apenas la pareja juega su primer hoyo', () => {
    render(<TeamLeaderboard holeCount={9} teams={[{ ...equipo('Los A', 4, 0, 1), salida: '2026-12-12T11:10:00Z' }]} />)
    expect(celdas(0)[3]).toBe('1')
  })

  it('una pareja jugando a par muestra E', () => {
    render(<TeamLeaderboard holeCount={9} teams={[equipo('Los A', 16, 0, 4)]} />)
    const [, , aPar] = celdas(0)
    expect(aPar).toBe('E')
  })
  it('la fila es de una línea: los jugadores van en la tarjeta, no bajo el nombre', () => {
    render(<TeamLeaderboard holeCount={9} teams={[equipo('Los A', 16, 0, 4)]} />)
    expect(document.querySelector('tbody td button')?.textContent).toBe('Los A')
  })
})
