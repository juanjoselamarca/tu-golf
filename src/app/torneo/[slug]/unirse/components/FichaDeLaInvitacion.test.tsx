// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import type { JoinInfoTournament } from '@/lib/data/tournaments/joinFlow'
import { FichaDeLaInvitacion } from './FichaDeLaInvitacion'
import { PieDeInscripcion } from './PieDeInscripcion'
import { fichaDeLaInvitacion } from '../ficha-de-la-invitacion'
import type { DatosDeLaInvitacion } from '@/lib/data/tournaments/datos-de-la-invitacion-tipos'

afterEach(cleanup)

const torneo = (format: string, formato_juego: string | null = null): JoinInfoTournament => ({
  id: 't1', name: 'LB Ryder Cup 2026', slug: 'lb', format, formato_juego, modo_juego: 'neto', status: 'open',
  organizer_id: 'o', hcp_calc_mode: null, date_end: null, date_start: '2026-12-12', codigo: null,
  course_name: 'C.G. Los Leones', course_id: null, tees: null, courses: null,
})

const SIN: DatosDeLaInvitacion = { organizador: null, equipos: null }

function pintar(t: JoinInfoTournament, datos: DatosDeLaInvitacion = SIN, capacity: { full: boolean; maxPlayers: number | null; approved: number } = { full: false, maxPlayers: 12, approved: 8 }) {
  render(<FichaDeLaInvitacion nombre={t.name} ficha={fichaDeLaInvitacion(t, capacity, datos)} />)
}

describe('FichaDeLaInvitacion', () => {
  it('el nombre es el único h1 y el club va con su nombre oficial y su logo', () => {
    pintar(torneo('match_play'), { organizador: 'Jugador 1', equipos: { A: 'Team Jr.', B: 'Team Sr.' } })
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['LB Ryder Cup 2026'])
    expect(screen.getByText('C.G. Los Leones')).toBeTruthy()
    expect(document.querySelector('img[src="/clubes/5.webp"]')).toBeTruthy()
  })

  it('la tabla de clave y valor: equipos, organiza y cupos', () => {
    pintar(torneo('match_play'), { organizador: 'Jugador 1', equipos: { A: 'Team Jr.', B: 'Team Sr.' } })
    const claves = Array.from(document.querySelectorAll('dt')).map((d) => d.textContent)
    expect(claves).toEqual(['Cuándo', 'Dónde', 'Formato', 'Equipos', 'Organiza', 'Cupos'])
    expect(screen.getByText('Match Play · Neto')).toBeTruthy()
    expect(screen.getByText('Team Jr.')).toBeTruthy()
    expect(screen.getByText('Jugador 1')).toBeTruthy()
    expect(within(screen.getByTestId('fila-cupos')).getByText('8')).toBeTruthy()
  })

  it('sin cupo configurado no hay fila de cupos', () => {
    pintar(torneo('stroke_play'), SIN, { full: false, maxPlayers: null, approved: 3 })
    expect(screen.queryByTestId('fila-cupos')).toBeNull()
  })

  it.each([
    ['foursome', 'Foursome · Neto'],
    ['scramble', 'Scramble · Neto'],
    ['best_ball', 'Best Ball · Neto'],
    ['stableford', 'Stableford · Neto'],
  ])('formato %s → «%s»', (format, label) => {
    pintar(torneo(format))
    expect(screen.getByText(label)).toBeTruthy()
  })

  it('manda formato_juego sobre la columna vieja format (torneos por equipos anteriores al 12-may)', () => {
    pintar(torneo('stroke_play', 'scramble'))
    expect(screen.getByText('Scramble · Neto')).toBeTruthy()
    expect(screen.queryByText(/Stroke Play/)).toBeNull()
  })
})

describe('PieDeInscripcion', () => {
  it('dice con quién se inscribe y el botón Inscribirme', () => {
    render(<PieDeInscripcion profile={{ name: 'Jugador 2', indice: 12.4, genero: null }} inscribing={false} onInscribirse={() => {}} />)
    expect(screen.getByText('Jugador 2')).toBeTruthy()
    expect(screen.getByText('Índice: 12.4')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Inscribirme' })).toBeTruthy()
  })

  it('mientras inscribe queda deshabilitado', () => {
    render(<PieDeInscripcion profile={{ name: 'Jugador 2', indice: 12.4, genero: null }} inscribing onInscribirse={() => {}} />)
    expect((screen.getByRole('button', { name: 'Inscribiendo...' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
