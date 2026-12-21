// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { EventoCard, TournamentCard } from './TarjetasMisTorneos'
import type { TorneoDelOrganizador } from '@/lib/data/tournaments/lista-organizador'

const base: TorneoDelOrganizador = {
  id: 'r', name: 'LB Open 2026 Ryder', slug: 'lb-ryder', format: 'match_play', status: 'open',
  date_start: '2026-12-10', date_end: null, hole_count: 9, player_count: 16,
}
const ryder = base
const ph: TorneoDelOrganizador = { ...base, id: 'p', name: 'LB Open 2026 Padre-Hijo', slug: 'lb-ph', format: 'scramble', player_count: 1 }
const evento = { id: 'e1', slug: 'lb-open-abc', nombre: 'LB Open 2026', torneo_primero: 'r', torneo_segundo: 'p' }

describe('TournamentCard (Mis Torneos)', () => {
  it('lleva al panel y ofrece repetirlo, sin un link dentro del otro', () => {
    const { container } = render(<TournamentCard tournament={ph} />)
    expect(container.querySelectorAll('a a')).toHaveLength(0)
    expect(container.querySelectorAll('a')[0].getAttribute('href')).toContain('lb-ph')
    expect(screen.getByRole('link', { name: 'Repetir LB Open 2026 Padre-Hijo' }).getAttribute('href')).toBe('/organizador/nuevo?repetir=p')
  })
})

describe('EventoCard (Mis Torneos)', () => {
  it('es UNA tarjeta que lleva al panel del evento, con sus dos torneos en el orden recibido y sin repetir el nombre del evento', () => {
    render(<EventoCard evento={evento} torneos={[ryder, ph]} />)
    const card = screen.getByTestId('mis-torneos-evento')
    expect(card.tagName).toBe('A')
    expect(card.getAttribute('href')).toBe('/organizador/evento/lb-open-abc')
    // Un solo destino: adentro no hay otros links (un link dentro de otro no es HTML válido).
    expect(card.querySelectorAll('a')).toHaveLength(0)
    expect(within(card).getByRole('heading', { name: 'LB Open 2026' })).toBeTruthy()
    expect(within(card).getByText('Evento · 2 torneos')).toBeTruthy()
    const filas = within(card).getAllByRole('listitem')
    expect(within(filas[0]).getByText('Ryder')).toBeTruthy()
    expect(within(filas[1]).getByText('Padre-Hijo')).toBeTruthy()
    expect(within(filas[1]).getByText('1 jugador')).toBeTruthy()
  })

  it('dentro del evento inscribe el comité: «Armando lista», como en el panel del evento; suelto, «Inscripciones abiertas»', () => {
    const abierto = { ...ryder, date_start: '2099-01-01' }
    render(<EventoCard evento={evento} torneos={[abierto]} />)
    expect(within(screen.getByTestId('mis-torneos-evento')).getByText('Armando lista')).toBeTruthy()
    expect(screen.queryByText('Inscripciones abiertas')).toBeNull()
    render(<TournamentCard tournament={abierto} />)
    expect(screen.getByText('Inscripciones abiertas')).toBeTruthy()
  })

  it('con un solo torneo en la lista, lo dice en singular', () => {
    render(<EventoCard evento={evento} torneos={[ph]} />)
    expect(screen.getByText('Evento · 1 torneo')).toBeTruthy()
  })
})
