// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { TournamentActionsBar } from './TournamentActionsBar'

// LB Open (02-dic): con la portada del «Torneo dos formatos» ya compartible, «Compartir link» de la barra copiaba
// el link de inscripción de UN torneo; el WhatsApp de la tarjeta ya mandaba la portada. Ahora ambos dicen lo mismo.
const props = {
  tournamentStatus: 'open', slug: 'lb-ryder', playersCount: 4, motivoNoIniciar: null, starting: false,
  preparandoInicio: false, closing: false, opening: false, allRoundsClosed: false,
  onStart: vi.fn(), onOpenInscriptions: vi.fn(), onClose: vi.fn(), onReopen: vi.fn(),
}

describe('TournamentActionsBar · Compartir link', () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  beforeEach(() => {
    writeText.mockClear()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })

  it('con portada compartible copia el link del evento', async () => {
    render(<TournamentActionsBar {...props} portadaSlug="lb-open" />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartir link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/evento/lb-open`))
  })

  it('sin portada copia el link de inscripción del torneo', async () => {
    render(<TournamentActionsBar {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartir link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/torneo/lb-ryder/unirse`))
  })
})
