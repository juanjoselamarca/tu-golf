// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('qrcode.react', () => ({ QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} /> }))

import { TournamentInvitationCard } from './TournamentInvitationCard'
import { TORNEO_VISIBLE_PUBLICO_STATUSES } from '@/golf/tournament-status'

// LB-13 (29-nov): en borrador el panel ofrecía QR, WhatsApp y "Copiar link de invitación", pero ese link
// todavía no inscribe a nadie (antes decía «no existe»; hoy, «el organizador todavía no abre el torneo»). Si el organizador lo manda antes de abrir
// inscripciones, todos lo ven roto.
describe('TournamentInvitationCard', () => {
  it('en borrador no ofrece link, QR, WhatsApp ni código: dice que se activan al abrir inscripciones', () => {
    render(<TournamentInvitationCard slug="lb-open" codigo="ABC123" tournamentName="LB Open" status="draft" />)
    expect(screen.queryByTestId('qr')).toBeNull()
    expect(document.querySelector('a[href*="wa.me"]')).toBeNull()
    expect(screen.queryByText(/Copiar link de invitación/)).toBeNull()
    expect(screen.queryByText('ABC123')).toBeNull()
    expect(screen.getByText(/se activan al abrir inscripciones/)).toBeTruthy()
    expect(screen.getByText(/Abrir inscripciones/)).toBeTruthy()
  })

  it.each(TORNEO_VISIBLE_PUBLICO_STATUSES)('con el torneo visible (%s) ofrece QR, WhatsApp y el link de /unirse', (status) => {
    render(<TournamentInvitationCard slug="lb-open" codigo="ABC123" tournamentName="LB Open" status={status} />)
    expect(screen.getByTestId('qr').getAttribute('data-value')).toMatch(/\/torneo\/lb-open\/unirse$/)
    expect(document.querySelector('a[href*="wa.me"]')).not.toBeNull()
    expect(screen.getByText(/Copiar link de invitación/)).toBeTruthy()
    expect(screen.queryByTestId('invitacion-borrador')).toBeNull()
  })
})
