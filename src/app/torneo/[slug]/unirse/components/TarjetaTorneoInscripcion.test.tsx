// @vitest-environment jsdom
// La ficha de inscripción nombra el formato con la fuente única (`formatLabel` de @/golf/core/rules).
// Antes tenía su propia lista sin Foursome: un torneo foursome se mostraba como "foursome" (la clave cruda).
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { TarjetaTorneoInscripcion } from './TarjetaTorneoInscripcion'
import type { JoinInfoTournament } from '@/lib/data/tournaments/joinFlow'

afterEach(cleanup)

const torneo = (format: string, formato_juego: string | null = null): JoinInfoTournament => ({
  id: 't1', name: 'Copa', slug: 'copa', format, formato_juego, status: 'open', organizer_id: 'o',
  hcp_calc_mode: null, date_end: null, date_start: '2026-10-30', codigo: null, course_name: 'Club', course_id: null, tees: null, courses: null,
})

describe('TarjetaTorneoInscripcion · formato', () => {
  it.each([
    ['foursome', 'Foursome'],
    ['scramble', 'Scramble'],
    ['best_ball', 'Best Ball'],
    ['stableford', 'Stableford'],
  ])('%s → "%s"', (format, label) => {
    render(<TarjetaTorneoInscripcion tournament={torneo(format)} />)
    expect(screen.getByText(label)).toBeTruthy()
  })

  it('manda formato_juego sobre la columna vieja format (torneos por equipos anteriores al 12-may)', () => {
    render(<TarjetaTorneoInscripcion tournament={torneo('stroke_play', 'scramble')} />)
    expect(screen.getByText('Scramble')).toBeTruthy()
    expect(screen.queryByText('Stroke Play')).toBeNull()
  })
})

// Regla de producto (Juanjo, 9-dic): el club se nombra con el nombre oficial FedeGolf, nunca recortado.
// Antes la ficha de /unirse del LB Open decía «Los Leones» (el recorrido) en vez de «C.G. Los Leones».
describe('TarjetaTorneoInscripcion · cancha', () => {
  const conCancha = (nombre: string): JoinInfoTournament => ({
    ...torneo('match_play'),
    course_name: nombre,
    courses: { nombre, ciudad: null, slope_rating: null, course_rating: null, par_total: null } as JoinInfoTournament['courses'],
  })

  it('muestra el club oficial completo, sin el recorrido que lo repite ni el género', () => {
    render(<TarjetaTorneoInscripcion tournament={conCancha('C.G. Los Leones - Los Leones (VARONES)')} />)
    expect(screen.getByText('C.G. Los Leones')).toBeTruthy()
    expect(screen.queryByText('Los Leones')).toBeNull()
  })

  it('una cancha que no es del catálogo se muestra tal cual, sin el género', () => {
    render(<TarjetaTorneoInscripcion tournament={conCancha('Cancha Inventada (DAMAS)')} />)
    expect(screen.getByText('Cancha Inventada')).toBeTruthy()
  })
})
