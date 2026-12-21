// @vitest-environment jsdom
import { SITE_URL } from '@/lib/site-url'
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
    expect(screen.getByTestId('qr').getAttribute('data-value')).toBe(`${SITE_URL}/torneo/lb-open/unirse`)
    expect(document.querySelector('a[href*="wa.me"]')).not.toBeNull()
    expect(screen.getByText(/Copiar link de invitación/)).toBeTruthy()
    expect(screen.queryByTestId('invitacion-borrador')).toBeNull()
  })

  it("vinculado y compartible: WhatsApp y el link principal llevan a la PORTADA; el QR sigue inscribiendo aquí", () => {
    render(<TournamentInvitationCard slug="ryder" codigo="ABC123" tournamentName="Ryder" status="open" portada={{ slug: "lb-open-x", nombre: "LB Open" }} />)
    const wa = decodeURIComponent(screen.getByTestId("invitacion-whatsapp").getAttribute("href") ?? "")
    expect(wa).toMatch(/LB Open/)
    expect(wa.endsWith('/evento/lb-open-x')).toBe(true)
    expect(wa).not.toMatch(/unirse/)
    expect(screen.getByText("Copiar link de la portada")).toBeTruthy()
    expect(screen.getByTestId("invitacion-copiar-inscripcion")).toBeTruthy()
    expect(screen.getByTestId("qr").getAttribute("data-value")?.endsWith('/torneo/ryder/unirse')).toBe(true)
  })

  it("sin portada no cambia nada: WhatsApp a /unirse y sin el link extra", () => {
    render(<TournamentInvitationCard slug="ryder" codigo="ABC123" tournamentName="Ryder" status="open" portada={null} />)
    const wa = decodeURIComponent(screen.getByTestId("invitacion-whatsapp").getAttribute("href") ?? "")
    expect(wa.endsWith('/torneo/ryder/unirse')).toBe(true)
    expect(screen.queryByTestId("invitacion-copiar-inscripcion")).toBeNull()
  })

  it("torneo de un evento (inscribe el comité): sin QR, sin código ni link de inscripción; solo la portada", () => {
    render(<TournamentInvitationCard slug="ryder" codigo="ABC123" tournamentName="Ryder" status="open" portada={{ slug: "lb-open-x", nombre: "LB Open" }} inscribeElComite />)
    expect(screen.getByText("Compartir el evento")).toBeTruthy()
    expect(screen.queryByTestId("qr")).toBeNull()
    expect(screen.queryByText("ABC123")).toBeNull()
    expect(screen.queryByTestId("invitacion-copiar-inscripcion")).toBeNull()
    const wa = decodeURIComponent(screen.getByTestId("invitacion-whatsapp").getAttribute("href") ?? "")
    expect(wa.endsWith('/evento/lb-open-x')).toBe(true)
    expect(document.body.innerHTML).not.toMatch(/unirse/)
  })

  it("torneo de un evento sin portada pública todavía: lo dice, sin QR ni link de inscripción", () => {
    render(<TournamentInvitationCard slug="ryder" codigo="ABC123" tournamentName="Ryder" status="open" portada={null} inscribeElComite />)
    expect(screen.getByTestId("invitacion-comite-sin-portada")).toBeTruthy()
    expect(screen.queryByTestId("qr")).toBeNull()
    expect(screen.queryByTestId("invitacion-whatsapp")).toBeNull()
    expect(document.body.innerHTML).not.toMatch(/unirse/)
  })
})
