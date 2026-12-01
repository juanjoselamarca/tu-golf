import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import { CopaCerrada } from './CopaCerrada'

const match = (n: number, extra: Partial<MatchEnVivo>): MatchEnVivo => ({
  id: `g${n}`, grupo: `Match ${n}`, a: { nombre: `Junior ${n}`, lado: 'A' }, b: { nombre: `Senior ${n}`, lado: 'B' },
  estado: 'cerrado', marcador: '3&2', lider: 'b', jugados: 7, hoyos: [], valor: 1, capitanes: false, ...extra,
})

// Ryder cerrado, seis singles: Senior gana 3, Junior gana 1 y dos empates → Senior 4, Junior 2.
const cerrada: CopaEnVivo = {
  lados: { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } },
  marcador: {
    oficial: { A: 2, B: 4 }, proyectado: { A: 2, B: 4 }, cerrados: 6, porCerrar: 0, enJuego: 0, sinEmpezar: 0, sinTerminar: 0,
    puntosEnJuego: 6, puntosParaGanar: 3.5, decidida: 'B', virtual: null,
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
    const { unmount } = render(<CopaCerrada copa={conCortado} audiencia="player" slug="ryder" />)
    expect(screen.getByText('Falta resolver 2 matches')).toBeTruthy()
    expect(screen.getAllByText('Sin terminar')).toHaveLength(2)
    // No es un resultado final: el título lo dice; el espectador no ve el aviso del organizador.
    expect(screen.getByRole('heading', { name: 'Copa sin definir' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Resultado final' })).toBeNull()
    expect(screen.queryByText('La copa no está definida')).toBeNull()
    unmount()
    // El organizador ve cómo resolverlo (reabrir y anotar) con el camino a su panel.
    render(<CopaCerrada copa={conCortado} audiencia="organizer" slug="ryder" />)
    expect(screen.getByText('La copa no está definida')).toBeTruthy()
    expect(screen.getByText('Faltan 2 matches por terminar. Para definirla, reabre el torneo y anota los hoyos que faltan.')).toBeTruthy()
    const panel = screen.getByRole('link', { name: 'Ir al panel del torneo' })
    expect(panel.getAttribute('href')).toBe('/organizador/ryder/jugadores')
    expect(panel.style.minHeight).toBe('44px')
  })

  it('sin la copa (no se pudo leer) lo dice y ofrece reintentar; nunca un ganador de reemplazo', () => {
    render(<CopaCerrada copa={null} audiencia="player" slug="ryder" />)
    expect(screen.getByRole('status').textContent).toContain('No pudimos cargar el resultado de la copa.')
    const reintentar = screen.getByRole('link', { name: 'Reintentar' })
    expect(reintentar.getAttribute('href')).toBe('/torneo/ryder')
    expect(reintentar.style.minHeight).toBe('44px')
  })
})
