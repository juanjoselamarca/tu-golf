// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { TournamentActionsBar } from './TournamentActionsBar'
import { SITE_URL } from '@/lib/site-url'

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
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${SITE_URL}/evento/lb-open`))
  })

  it('sin portada copia el link de inscripción del torneo', async () => {
    render(<TournamentActionsBar {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartir link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${SITE_URL}/torneo/lb-ryder/unirse`))
  })

  it('sin portapapeles ofrece el link del evento para copiarlo a mano', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true })
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null)
    render(<TournamentActionsBar {...props} portadaSlug="lb-open" />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartir link' }))
    await waitFor(() => expect(prompt).toHaveBeenCalledWith('Copia el link del evento:', `${SITE_URL}/evento/lb-open`))
    prompt.mockRestore()
  })
})
