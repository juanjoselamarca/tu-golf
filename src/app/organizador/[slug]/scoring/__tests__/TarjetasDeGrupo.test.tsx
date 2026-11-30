// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { TarjetasDeGrupo } from '../components/TarjetasDeGrupo'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

afterEach(cleanup)

const base: TarjetaDeGrupo = { grupoId: 'g1', nombre: 'Grupo 1', teeTime: '2026-12-10T11:30:00Z', rondaId: 'r1', codigo: 'ABC123', cerrada: false, jugadores: ['Juan', 'Pedro'] }

describe('TarjetasDeGrupo (panel del organizador en torneo por grupos)', () => {
  it('la tarjeta en curso lleva al scorer del grupo, con la hora de salida en Chile', () => {
    render(<TarjetasDeGrupo tarjetas={[base]} slug="lb-open" />)
    expect(screen.getByRole('link', { name: 'Anotar' }).getAttribute('href')).toBe('/ronda-libre/ABC123/score-grupo')
    expect(screen.getByText(/08:30/)).toBeTruthy()
    expect(screen.getByText('Juan · Pedro')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver leaderboard' }).getAttribute('href')).toBe('/torneo/lb-open')
  })

  it('la tarjeta cerrada se mira, no se anota; sin tarjeta no hay botón', () => {
    render(
      <TarjetasDeGrupo
        tarjetas={[{ ...base, cerrada: true }, { ...base, grupoId: 'g2', nombre: 'Grupo 2', codigo: null, rondaId: null }]}
        slug="lb-open"
      />,
    )
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Ver tarjeta' }).getAttribute('href')).toBe('/ronda-libre/ABC123')
    expect(screen.getByText('Sin tarjeta')).toBeTruthy()
  })
})
