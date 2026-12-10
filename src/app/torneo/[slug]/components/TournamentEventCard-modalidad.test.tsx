// @vitest-environment jsdom
// La tarjeta del evento nombra el modo igual que la cabecera (sufijoDeModalidad): «Stableford Gross», y el Match Play
// gross solo «Match Play».
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TournamentEventCard } from './TournamentEventCard'

function formato(formatoJuego: string, modoJuego: 'gross' | 'neto') {
  const { unmount } = render(
    <TournamentEventCard dateStart="2026-12-12" courseName="C.G. Los Leones" courseCity={null} formatoJuego={formatoJuego}
      modoJuego={modoJuego} totalHoyos={9} maxPlayers={null} enrolledCount={0} enrolledNames={[]} />,
  )
  const texto = screen.getByText(/ · 9 hoyos$/).textContent
  unmount()
  return texto
}

describe('TournamentEventCard — modalidad', () => {
  it('Stableford dice gross o neto; Match Play gross no lleva sufijo', () => {
    expect(formato('stableford', 'gross')).toBe('Stableford Gross · 9 hoyos')
    expect(formato('stableford', 'neto')).toBe('Stableford Neto · 9 hoyos')
    expect(formato('match_play', 'gross')).toBe('Match Play · 9 hoyos')
    expect(formato('match_play', 'neto')).toBe('Match Play Neto · 9 hoyos')
  })
})
