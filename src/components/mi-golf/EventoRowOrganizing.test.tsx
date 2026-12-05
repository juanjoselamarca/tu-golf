// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EventoRowOrganizing } from './CompetenciaTab'
import type { OrganizingTournament } from '@/lib/mi-golf/dashboard-derive'

const evento = { id: 'e1', slug: 'lb-open-abc', nombre: 'LB Open 2026', torneo_primero: 'r', torneo_segundo: 'p' }
const torneo = (id: string, name: string, estado: OrganizingTournament['estado'], etiqueta = 'Inscripciones abiertas') =>
  ({ id, name, slug: id, estado, etiqueta, inscritos: 0, hoyoActual: null }) as unknown as OrganizingTournament

describe('EventoRowOrganizing (Mi Golf)', () => {
  it('una fila con el nombre del evento y sus torneos acortados, a la portada con ?portada=1', () => {
    render(<EventoRowOrganizing evento={evento} torneos={[torneo('r', 'LB Open 2026 Ryder', 'por_jugar'), torneo('p', 'LB Open 2026 Padre-Hijo', 'por_jugar')]} />)
    const fila = screen.getByTestId('mi-golf-evento')
    expect(fila.getAttribute('href')).toBe('/evento/lb-open-abc?portada=1')
    expect(screen.getByText('LB Open 2026')).toBeTruthy()
    expect(screen.getByText('Ryder · Padre-Hijo')).toBeTruthy()
    expect(screen.getByText('Evento')).toBeTruthy()
  })

  it('«En curso» si alguno de sus torneos lo está', () => {
    render(<EventoRowOrganizing evento={evento} torneos={[torneo('r', 'Ryder', 'en_curso'), torneo('p', 'Padre-Hijo', 'por_jugar')]} />)
    expect(screen.getByText('En curso')).toBeTruthy()
  })

  it('«Fecha vencida» si todos quedaron sin iniciar con la fecha pasada', () => {
    render(<EventoRowOrganizing evento={evento} torneos={[torneo('r', 'Ryder', 'vencido', 'Fecha vencida'), torneo('p', 'Padre-Hijo', 'vencido', 'Fecha vencida')]} />)
    expect(screen.getByText('Fecha vencida')).toBeTruthy()
  })
})
