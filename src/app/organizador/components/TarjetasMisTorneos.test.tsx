// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { EventoCard } from './TarjetasMisTorneos'
import type { TorneoDelOrganizador } from '@/lib/data/tournaments/lista-organizador'

const base: TorneoDelOrganizador = {
  id: 'r', name: 'LB Open 2026 Ryder', slug: 'lb-ryder', format: 'match_play', status: 'open',
  date_start: '2026-12-10', date_end: null, hole_count: 9, player_count: 16,
}
const ryder = base
const ph: TorneoDelOrganizador = { ...base, id: 'p', name: 'LB Open 2026 Padre-Hijo', slug: 'lb-ph', format: 'scramble', player_count: 1 }
const evento = { id: 'e1', slug: 'lb-open-abc', nombre: 'LB Open 2026', torneo_primero: 'r', torneo_segundo: 'p' }

describe('EventoCard (Mis Torneos)', () => {
  it('muestra el evento con sus dos torneos, cada uno a su panel, en el orden recibido y sin repetir el nombre del evento', () => {
    render(<EventoCard evento={evento} torneos={[ryder, ph]} />)
    const card = screen.getByTestId('mis-torneos-evento')
    expect(within(card).getByRole('heading', { name: 'LB Open 2026' })).toBeTruthy()
    expect(within(card).getByText('Evento · 2 torneos')).toBeTruthy()
    const paneles = within(card).getAllByRole('listitem').map(li => within(li).getByRole('link'))
    expect(paneles.map(a => a.getAttribute('href'))).toEqual(['/organizador/lb-ryder/jugadores', '/organizador/lb-ph/jugadores'])
    expect(within(paneles[0]).getByText('Ryder')).toBeTruthy()
    expect(within(paneles[1]).getByText('Padre-Hijo')).toBeTruthy()
    expect(within(paneles[1]).getByText('1 jugador')).toBeTruthy()
  })

  it('la portada del evento va con ?portada=1 (el organizador la ve aunque anote)', () => {
    render(<EventoCard evento={evento} torneos={[ryder, ph]} />)
    expect(screen.getByRole('link', { name: 'Ver portada del evento' }).getAttribute('href')).toBe('/evento/lb-open-abc?portada=1')
  })

  it('con un solo torneo en la lista, lo dice en singular', () => {
    render(<EventoCard evento={evento} torneos={[ph]} />)
    expect(screen.getByText('Evento · 1 torneo')).toBeTruthy()
  })
})
