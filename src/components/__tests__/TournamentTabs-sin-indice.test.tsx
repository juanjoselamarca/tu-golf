// Sin hándicap se compite solo en gross (Juanjo, 28-dic-2026): en la tabla neta va su gross, sin posición y con un guion
// que se lee «Sin índice»; en la gross no va nada en el lugar del hándicap.
import { describe, it, expect } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import TournamentTabs from '@/components/TournamentTabs'
import type { Player } from '@/lib/golf-data'

const jugador = (over: Partial<Player>): Player => ({
  pos: 1, id: 'j1', name: 'Ana', country: 'CL', cat: 'General', hcp: 18, hcpDisplay: 18, today: 0, total: 0, holes: 18,
  grossTotal: 90, netTotal: 72, status: 'F', scores: Array(18).fill(5), claveEmpate: '0#0', ...over,
})
const sinIndice = jugador({ id: 'j2', name: 'Beto', pos: 2, hcp: null, hcpDisplay: null, sinIndice: true, grossTotal: 72, netTotal: undefined, total: 0, scores: Array(18).fill(4), claveEmpate: null })

const pintar = (modoJuego: 'neto' | 'gross', players: Player[]) => render(
  <TournamentTabs players={players} groups={[]} modoJuego={modoJuego} totalHoyos={18} isLive={false}
    gwi={{ jugadores: [], results: [] }} playerIdToIndex={{}} formato="stroke_play" />,
)

describe('TournamentTabs — jugador sin índice', () => {
  it('neto: guion con «Sin índice» y su resultado marcado como gross', () => {
    const { container } = pintar('neto', [jugador({}), sinIndice])
    expect(screen.getAllByTestId('celda-hcp').map((c) => c.textContent)).toEqual(['18', '—Sin índice'])
    expect(screen.getAllByText('gross')).toHaveLength(1)
    expect(container.textContent).not.toContain('S/Ind')
  })

  it('gross: la celda queda vacía y nada dice «gross» ni «Sin índice»', () => {
    pintar('gross', [jugador({}), { ...sinIndice, claveEmpate: '0#0' }])
    expect(screen.getAllByTestId('celda-hcp').map((c) => c.textContent)).toEqual(['18', ''])
    expect(screen.queryByText('Sin índice')).toBeNull()
  })

  it('stableford neto: su fila son golpes contra el par, nunca puntos; la de los demás, puntos', () => {
    const tabla = (players: Player[]) => render(
      <TournamentTabs players={players} groups={[]} modoJuego="neto" totalHoyos={18} isLive={false}
        gwi={{ jugadores: [], results: [] }} playerIdToIndex={{}} formato="stableford" />,
    )
    const puntajes = () => screen.getAllByTestId('celda-puntaje').map((c) => c.textContent)
    const beto = { ...sinIndice, total: -2, grossTotal: 70 }
    tabla([jugador({ total: 36, stablefordTotal: 36 }), beto])
    expect(puntajes()).toEqual(['36', '-2'])
    // Su tarjeta tampoco habla de puntos: sus golpes, como la fila.
    fireEvent.click(screen.getByText('Beto'))
    expect(screen.queryByText(/pts|puntos/)).toBeNull()
    cleanup()
    // En la vista gross compite por puntos y su fila los dice.
    tabla([{ ...beto, total: 38, stablefordTotal: 38, claveEmpate: '0#0' }])
    expect(puntajes()).toEqual(['38'])
  })

  it('un índice 0 se ve 0 y compite en neto', () => {
    pintar('neto', [jugador({ hcp: 0, hcpDisplay: 0, grossTotal: 72 })])
    expect(screen.getByTestId('celda-hcp').textContent).toBe('0')
    expect(screen.queryByText('gross')).toBeNull()
  })
})
