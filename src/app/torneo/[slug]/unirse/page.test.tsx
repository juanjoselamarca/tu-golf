// @vitest-environment jsdom
// LB-13: con el torneo en borrador, /unirse dice «El organizador todavía no abre el torneo»; nunca «no existe»,
// una pantalla vacía ni el «← Volver al torneo» (la ficha de un borrador no es pública).
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'copa' }) }))
const reintentarCarga = vi.fn()
const estado = vi.hoisted(() => ({ actual: {} as Record<string, unknown> }))
vi.mock('./hooks/useInscripcionTorneo', () => ({ useInscripcionTorneo: () => estado.actual }))

import UnirsePage from './page'

const BASE = {
  loading: false, tournament: null, profile: null, alreadyRegistered: false, capacity: null,
  invitados: { permitido: true }, authenticated: false, inscribing: false, error: null, success: false,
  loadFailed: false, enBorrador: false, guestName: '', setGuestName: () => {}, guestHandicap: '',
  setGuestHandicap: () => {}, guestJoining: false, accesoInvitadoPerdido: false, reintentarCarga,
  handleInscribirse: () => {}, handleGuestJoin: () => {},
}

describe('/torneo/[slug]/unirse · torneo en borrador', () => {
  it('muestra el aviso y «Volver a revisar» recarga', () => {
    estado.actual = { ...BASE, enBorrador: true }
    render(<UnirsePage />)
    expect(screen.getByText('El organizador todavía no abre el torneo')).toBeTruthy()
    expect(screen.queryByText(/no existe/)).toBeNull()
    expect(screen.queryByRole('link', { name: /Volver al torneo/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a revisar' }))
    expect(reintentarCarga).toHaveBeenCalledTimes(1)
  })

  it('fuera del borrador conserva «← Volver al torneo»', () => {
    estado.actual = { ...BASE, loading: true }
    render(<UnirsePage />)
    expect(screen.getByRole('link', { name: /Volver al torneo/ })).toBeTruthy()
  })
})
