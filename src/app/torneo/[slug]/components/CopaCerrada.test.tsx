import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import { CopaCerrada } from './CopaCerrada'

const match = (n: number, extra: Partial<MatchEnVivo>): MatchEnVivo => ({
  id: `g${n}`, grupo: `Match ${n}`, a: { nombre: `Junior ${n}`, lado: 'A' }, b: { nombre: `Senior ${n}`, lado: 'B' },
  estado: 'cerrado', marcador: '3&2', lider: 'b', jugados: 7, hoyos: [], ...extra,
})

// Ryder cerrado, seis singles: Senior gana 3, Junior gana 1 y dos empates → Senior 4, Junior 2.
const cerrada: CopaEnVivo = {
  lados: { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } },
  marcador: {
    oficial: { A: 2, B: 4 }, proyectado: { A: 2, B: 4 }, cerrados: 6, porCerrar: 0, enJuego: 0, sinEmpezar: 0, sinTerminar: 0,
    puntosParaGanar: 3.5, decidida: 'B', virtual: null,
  },
  sinMarcador: [],
  matches: [
    match(1, {}), match(2, { marcador: '1 UP' }), match(3, { marcador: '2&1' }),
    match(4, { lider: 'a', marcador: '4&3' }), match(5, { lider: null, marcador: 'AS' }), match(6, { lider: null, marcador: 'AS' }),
  ],
}

describe('CopaCerrada (ficha de una copa match play cerrada)', () => {
  it('muestra el ganador, el marcador y cada match con su resultado; ningún podio', () => {
    render(<CopaCerrada copa={cerrada} audiencia="player" slug="ryder" />)
    expect(screen.getByRole('heading', { name: 'Resultado final' })).toBeTruthy()
    expect(screen.getByText('Senior gana la copa')).toBeTruthy()
    expect(screen.getByLabelText('Senior: 4 puntos')).toBeTruthy()
    expect(screen.getByLabelText('Junior: 2 puntos')).toBeTruthy()
    expect(screen.getAllByText('Ganó 3&2')).toHaveLength(1)
    expect(screen.getByText('Ganó 1 UP')).toBeTruthy()
    expect(screen.getAllByText('Empate')).toHaveLength(2)
    expect(screen.queryByText('Podio')).toBeNull()
  })

  it('un match cortado (tarjeta cerrada a medio match) sigue el criterio del en vivo: «Falta resolver»', () => {
    const conCortado: CopaEnVivo = {
      ...cerrada,
      marcador: { ...cerrada.marcador!, oficial: { A: 1, B: 3 }, proyectado: { A: 1, B: 3 }, cerrados: 4, sinTerminar: 2, decidida: null },
      matches: [...cerrada.matches.slice(0, 4), match(5, { estado: 'sin_terminar', lider: 'a', marcador: '1 UP' }), match(6, { estado: 'sin_terminar', lider: null, marcador: '' })],
    }
    render(<CopaCerrada copa={conCortado} audiencia="player" slug="ryder" />)
    expect(screen.getByText('Falta resolver 2 matches')).toBeTruthy()
    expect(screen.getAllByText('Sin terminar')).toHaveLength(2)
  })

  it('sin la copa (no se pudo leer) lo dice y ofrece reintentar; nunca un ganador de reemplazo', () => {
    render(<CopaCerrada copa={null} audiencia="player" slug="ryder" />)
    expect(screen.getByRole('status').textContent).toContain('No pudimos cargar el resultado de la copa.')
    const reintentar = screen.getByRole('link', { name: 'Reintentar' })
    expect(reintentar.getAttribute('href')).toBe('/torneo/ryder')
    expect(reintentar.style.minHeight).toBe('44px')
  })
})
