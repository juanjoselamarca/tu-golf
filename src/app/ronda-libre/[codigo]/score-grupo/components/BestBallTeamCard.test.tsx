import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { BestBallTeamCard, type BestBallTeamCardProps } from './BestBallTeamCard'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { anclaDeTarjetaDelHoyo } from '../hooks/usePasoDeHoyo'

afterEach(cleanup)

const HOYOS = Array.from({ length: 18 }, (_, i) => i + 1)

function tarjeta(over: Partial<BestBallTeamCardProps> = {}) {
  const props: BestBallTeamCardProps = {
    equipo: { id: 'e1', nombre: 'Los Lamarca', jugadorIds: ['a', 'b'] },
    jugadores: [{ id: 'a', nombre: 'Juan José Lamarca' }, { id: 'b', nombre: 'Max Undurraga' }],
    // Hoyo 1 (par 4, SI 1): A hace 6 y recibe 1 golpe (neto 5); B hace 4 sin golpe (neto 4): B lleva la mejor bola.
    scores: { a: { 1: 6 }, b: { 1: 4 } },
    playerHcp: { a: 12, b: 0 }, playerDisplayHcp: { a: 12, b: 0 }, playerDotHcps: { a: 12, b: 0 },
    modoJuego: 'neto', currentHole: 1, par: 4, strokeIndex: 1,
    parMap: Object.fromEntries(HOYOS.map(h => [h, 4])), strokeIndexByHole: Object.fromEntries(HOYOS.map(h => [h, h])),
    totalHoles: 18, hoyos: HOYOS, onIncrement: vi.fn(), onDecrement: vi.fn(), theme: SCORER_THEME,
    ...over,
  }
  render(<BestBallTeamCard {...props} />)
  return props
}

function fila(jugadorId: string) {
  return within(document.getElementById(anclaDeTarjetaDelHoyo(jugadorId)) as HTMLElement)
}

describe('BestBallTeamCard · fila compacta (cuatro jugadores sin scroll, inbox 10-dic)', () => {
  it('cada jugador: nombre, HCP, punto del golpe que recibe y el neto del hoyo bajo el número', () => {
    tarjeta()
    expect(fila('a').getByText('HCP 12')).toBeTruthy()
    expect(fila('a').getByRole('img', { name: 'Recibe 1 golpe' })).toBeTruthy()
    expect(fila('a').getByText('neto 5')).toBeTruthy()
    expect(fila('b').queryByRole('img', { name: /Recibe/ })).toBeNull()
    expect(fila('b').getByText('neto 4')).toBeTruthy()
  })

  it('«Mejor bola» solo en quien gana el hoyo para el equipo', () => {
    tarjeta()
    expect(fila('b').getByText('Mejor bola')).toBeTruthy()
    expect(fila('a').queryByText('Mejor bola')).toBeNull()
  })

  it('en gross no hay neto del hoyo ni puntos de golpe', () => {
    tarjeta({ modoJuego: 'gross' })
    expect(screen.queryByText(/neto/i)).toBeNull()
    expect(screen.queryByRole('img', { name: /Recibe/ })).toBeNull()
  })

  it('− y + de cada jugador anotan a ese jugador', () => {
    const p = tarjeta()
    fireEvent.click(fila('b').getByRole('button', { name: '+' }))
    fireEvent.click(fila('a').getByRole('button', { name: '−' }))
    expect(p.onIncrement).toHaveBeenCalledWith('b')
    expect(p.onDecrement).toHaveBeenCalledWith('a')
  })

  it('segundo toque pendiente: el aviso aparece en la fila de ese jugador', () => {
    tarjeta({ pendiente: (jid) => jid === 'a' })
    expect(fila('a').getByText(/Toca otra vez para cambiar el score/)).toBeTruthy()
    expect(fila('b').queryByText(/Toca otra vez/)).toBeNull()
  })

  it('la cabecera dice cómo va el equipo con su rótulo (Neto)', () => {
    tarjeta()
    expect(screen.getByText('Los Lamarca')).toBeTruthy()
    expect(screen.getByTestId('resultado-de-la-pareja').textContent).toMatch(/^Neto/)
  })
})
