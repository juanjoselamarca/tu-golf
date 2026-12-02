// La portada del torneo suele ser el afiche (vertical, con horarios y logos). Antes se recortaba a
// 16:9 y se le superponía el nombre: en el LB Ryder Cup 2026 (afiche 1080×1551) el nombre chocaba con
// los horarios del afiche y se perdía más de la mitad de la imagen.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('../TournamentShareButton', () => ({ TournamentShareButton: () => null }))

import { TournamentHeader } from '../TournamentHeader'

afterEach(cleanup)

const props = {
  tournamentName: 'LB RYDER CUP 2026',
  courseName: 'Club de Golf Los Leones',
  totalHoyos: 9,
  format: 'match_play',
  modo: 'neto' as const,
  torneo: { status: 'open', date_start: '2099-12-10' },
  dateDisplay: '10 dic 2026',
  coverImageUrl: 'https://example.com/afiche.jpg',
  codigo: null,
  slug: 'lb-ryder',
}

describe('TournamentHeader — portada', () => {
  it('muestra el afiche entero: sin recorte a 16:9', () => {
    render(<TournamentHeader {...props} />)
    const img = screen.getByTestId('portada-torneo') as HTMLImageElement
    expect(img.style.aspectRatio).toBe('')
    expect(img.style.objectFit).toBe('contain')
    expect(img.style.height).toBe('auto')
  })

  it('no le superpone texto: el nombre y la cancha aparecen una sola vez', () => {
    render(<TournamentHeader {...props} />)
    expect(screen.getAllByText('LB RYDER CUP 2026')).toHaveLength(1)
    expect(screen.getAllByText(/Club de Golf Los Leones/)).toHaveLength(1)
  })

  it('con el torneo en curso el afiche se achica (el leaderboard queda a la vista) y abre entero al tocarlo', () => {
    render(<TournamentHeader {...props} torneo={{ status: 'in_progress', date_start: '2026-12-01' }} />)
    const img = screen.getByTestId('portada-torneo') as HTMLImageElement
    expect(img.style.height).toBe('160px')
    const link = screen.getByRole('link', { name: /Ver afiche completo/ }) as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe(props.coverImageUrl)
  })

  it('antes del torneo el afiche no es un link', () => {
    render(<TournamentHeader {...props} />)
    expect(screen.queryByRole('link', { name: /Ver afiche completo/ })).toBeNull()
  })

  it('una portada que no es http(s) no se vuelve link', () => {
    render(<TournamentHeader {...props} coverImageUrl="javascript:alert(1)" torneo={{ status: 'in_progress', date_start: '2026-12-01' }} />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('sin portada no dibuja la imagen', () => {
    render(<TournamentHeader {...props} coverImageUrl={null} />)
    expect(screen.queryByTestId('portada-torneo')).toBeNull()
  })
})
