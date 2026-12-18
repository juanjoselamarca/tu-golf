import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { FilaDelMatchPropuesto } from '../../hooks/matchesPropuestos'
import { MatchesPropuestos } from './MatchesPropuestos'

const fila = (a: number, b: number, o: Partial<FilaDelMatchPropuesto> = {}): FilaDelMatchPropuesto => ({
  id: `g${a}`, nombre: `Match ${a}`, hora: '08:30',
  jugadores: [
    { id: `p${a}`, nombre: `Jugador ${a}`, lado: 'A', cifra: '9' },
    { id: `p${b}`, nombre: `Jugador ${b}`, lado: 'B', cifra: '5' },
  ],
  linea: { texto: `Jugador ${a} recibe 4`, tono: 'recibe' }, anota: `Anota: Jugador ${a}`, ...o,
})

function montar(o: Partial<Parameters<typeof MatchesPropuestos>[0]> = {}) {
  const props = {
    abierto: true, onCerrar: vi.fn(), onCambiar: vi.fn(), onUsar: vi.fn(), ocupado: false, columna: 'HCP',
    resumen: { titulo: 'Cerró la inscripción: 12 de 12.', detalle: 'Armamos 2 matches, Team Jr. contra Team Sr., con HCP parecido.' },
    equipos: { A: 'Team Jr.', B: 'Team Sr.' },
    filas: [fila(1, 2), fila(9, 10, { hora: '09:10', linea: { texto: 'Falta el tee de Jugador 9', tono: 'falta' }, anota: 'Anota: Jugador 10' })],
    ...o,
  }
  render(<MatchesPropuestos {...props} />)
  return props
}

describe('MatchesPropuestos (pantalla 7)', () => {
  it('pantalla completa con título, resumen, salida, HCP, golpes y anotador de cada match', () => {
    montar()
    const d = screen.getByRole('dialog', { name: 'Matches' })
    expect(d.textContent).toContain('Cerró la inscripción: 12 de 12.')
    const matches = within(d).getAllByTestId('match-propuesto')
    expect(matches).toHaveLength(2)
    expect(matches[0].textContent).toContain('08:30')
    expect(matches[0].textContent).toContain('Jugador 1 recibe 4')
    expect(matches[0].textContent).toContain('Anota: Jugador 1')
    expect(matches[1].getAttribute('aria-label')).toBe('Match 9, sale a las 09:10')
    // El equipo, que el cuadrado no dice, lo lee el lector de pantalla.
    expect(matches[0].textContent).toContain('Team Jr.')
  })

  it('«Usar estos matches» escribe; «Cambiar» lleva a ajustar; la flecha vuelve', () => {
    const p = montar()
    fireEvent.click(screen.getByRole('button', { name: 'Usar estos matches' }))
    expect(p.onUsar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    expect(p.onCambiar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Volver al panel' }))
    expect(p.onCerrar).toHaveBeenCalledTimes(1)
  })

  it('mientras se arma, los dos botones esperan (un doble toque no arma dos veces)', () => {
    const p = montar({ ocupado: true })
    const usar = screen.getByRole('button', { name: 'Armando…' })
    expect((usar as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Cambiar' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(usar)
    expect(p.onUsar).not.toHaveBeenCalled()
    // Y se ven apagados: el dorado pasa al gris del pie del panel y el texto baja a --text-2.
    expect(usar.style.background).toBe('var(--panel-boton-apagado)')
    expect(usar.style.color).toBe('var(--text-2)')
    expect(usar.style.cursor).toBe('not-allowed')
    expect(screen.getByRole('button', { name: 'Cambiar' }).style.color).toBe('var(--text-2)')
  })

  it('cerrada no pinta nada', () => {
    montar({ abierto: false })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
