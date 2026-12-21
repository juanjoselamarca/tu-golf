import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, render, fireEvent, within, screen } from '@testing-library/react'
vi.mock('@/lib/push-notifications', () => ({ getPushSupportStatus: () => ({ supported: true }) }))
import TeamLeaderboard from './TeamLeaderboard'
import type { LiveTeam } from '../types'

const jugador = (name: string) => ({ id: name, name } as unknown as LiveTeam['players'][number])
const PARES = [4, 4, 3, 5, 4, 4, 3, 5, 4]
const hoyos = (golpes: Array<number | null>) => PARES.map((par, i) => ({ numero: 10 + i, par, gross: golpes[i] ?? null }))

// Padre-Hijo (scramble neto, 10-18): bruto 20 en 5 hoyos (par 22) y HCP 2 → neto −4.
const lider: LiveTeam = {
  id: 'a', name: 'Lamarca', players: [jugador('Juan José'), jugador('Tomás')],
  team_scores_per_hole: [], team_total: 18, vs_par: -4, thru: 5, clave_empate: '0#0',
  modo: 'neto', gross_total: 20, gross_vs_par: -2, hcp_equipo: 2, hoyos: hoyos([4, 3, 3, 5, 5]),
}
const segundo: LiveTeam = { ...lider, id: 'b', name: 'Ross', vs_par: 1, gross_vs_par: 3, clave_empate: '1#0', hcp_equipo: 4 }

const encabezados = () => Array.from(document.querySelectorAll('thead th')).map((th) => th.textContent)
afterEach(cleanup)

describe('TeamLeaderboard — tablero neto de parejas (diseño v26 · 11)', () => {
  it('columnas Pos · Pareja · Neto · Gross · Thru, con el neto y el bruto de cada pareja', () => {
    render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[lider, segundo]} delEvento />)
    expect(encabezados()).toEqual(['Pos', 'Pareja', 'Neto', 'Gross', 'Thru'])
    const fila = Array.from(document.querySelectorAll('tbody tr')[0].querySelectorAll('td')).map((td) => td.textContent)
    expect(fila[2]).toBe('−4')
    expect(fila[3]).toBe('−2')
    expect(fila[4]).toBe('5')
    // Neto bajo par en verde y sobre par en ámbar (tokens AA de cada tema).
    const netos = Array.from(document.querySelectorAll('tbody tr')).map((tr) => (tr.querySelectorAll('td')[2] as HTMLElement).style.color)
    expect(netos).toEqual(['var(--status-live-fg)', 'var(--score-bogey-fg)'])
  })

  it('fuera de un evento el neto conserva el color de siempre (dorado bajo par, neutro sobre par)', () => {
    render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[lider, segundo]} />)
    const netos = Array.from(document.querySelectorAll('tbody tr')).map((tr) => (tr.querySelectorAll('td')[2] as HTMLElement).style.color)
    expect(netos).toEqual(['var(--brand-on-bg)', ''])
  })

  it('tocar la pareja abre su tarjeta: integrantes, formato · HCP · neto, bruto y hoyo a hoyo con «–» sin jugar', () => {
    render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[lider, segundo]} />)
    expect(screen.queryByTestId('tarjeta-del-equipo')).toBeNull()
    const boton = screen.getAllByRole('button', { expanded: false })[0]
    fireEvent.click(boton)
    expect(boton.getAttribute('aria-expanded')).toBe('true')
    const tarjeta = screen.getByTestId('tarjeta-del-equipo')
    expect(within(tarjeta).getByText('Juan José · Tomás')).toBeTruthy()
    expect(within(tarjeta).getByText(/HCP 2 · neto −4$/)).toBeTruthy()
    expect(within(tarjeta).getByLabelText('20 golpes').textContent).toBe('20−2')
    expect(within(tarjeta).getByText('IN')).toBeTruthy()
    expect(within(tarjeta).getAllByText('–')).toHaveLength(4)
    fireEvent.click(boton)
    expect(screen.queryByTestId('tarjeta-del-equipo')).toBeNull()
  })

  // Fable #1031 P1-C: sin número guardado la tarjeta decía «HCP 0».
  it('un equipo sin hándicap guardado muestra «HCP —», nunca «HCP 0»', () => {
    render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[{ ...lider, hcp_equipo: null }]} />)
    fireEvent.click(screen.getAllByRole('button')[0])
    const tarjeta = within(screen.getByTestId('tarjeta-del-equipo'))
    expect(tarjeta.getByText(/HCP — · neto/)).toBeTruthy()
    expect(tarjeta.queryByText(/HCP 0/)).toBeNull()
  })

  it('un equipo con handicap plus lo muestra con «+», nunca en negativo', () => {
    render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[{ ...lider, hcp_equipo: -1 }]} />)
    fireEvent.click(screen.getAllByRole('button')[0])
    expect(within(screen.getByTestId('tarjeta-del-equipo')).getByText(/HCP \+1 · neto/)).toBeTruthy()
  })

  it('vista bruta (sin neto): una sola columna Gross y la tarjeta sin HCP', () => {
    const bruto = (t: LiveTeam): LiveTeam => {
      const { hcp_equipo: _omit, ...resto } = t
      return { ...resto, modo: 'gross', vs_par: t.gross_vs_par ?? 0, team_total: t.gross_total ?? 0 }
    }
    render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[bruto(lider)]} />)
    expect(encabezados()).toEqual(['Pos', 'Pareja', 'Gross', 'Thru'])
    fireEvent.click(screen.getAllByRole('button')[0])
    expect(screen.getByTestId('tarjeta-del-equipo').textContent).not.toMatch(/HCP|neto/)
  })
})

describe('TeamLeaderboard — «Seguir» in the open card', () => {
  const abrir = () => fireEvent.click(screen.getAllByRole('button', { expanded: false })[0])

  it('while the teams can be followed, the card of a team with its own group offers to follow it as «la pareja»', () => {
    render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[{ ...lider, follow_group_id: 'g-1' }, segundo]} followSlug="ph" />)
    abrir()
    expect(within(screen.getByTestId('tarjeta-del-equipo')).getByRole('button', { name: 'Seguir a la pareja' })).toBeTruthy()
  })

  it('not without the slug (not followable now) nor without the team\'s group', () => {
    const { unmount } = render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[{ ...lider, follow_group_id: 'g-1' }, segundo]} />)
    abrir()
    expect(within(screen.getByTestId('tarjeta-del-equipo')).queryByRole('button', { name: /Seguir/ })).toBeNull()
    unmount()
    render(<TeamLeaderboard holeCount={9} formato="scramble" teams={[lider, segundo]} followSlug="ph" />)
    abrir()
    expect(within(screen.getByTestId('tarjeta-del-equipo')).queryByRole('button', { name: /Seguir/ })).toBeNull()
  })
})
