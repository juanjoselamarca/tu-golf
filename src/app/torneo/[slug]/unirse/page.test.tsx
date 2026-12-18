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

// Fable E v2: el organizador que abre el link de SU borrador recibe la salida al panel, aun si ya se inscribió
// como jugador (el caso del LB Open: el organizador juega). Si viera «Ya estás inscrito», compartiría un link que
// todavía no sirve para los demás.
describe('/torneo/[slug]/unirse · organizador en su borrador', () => {
  const BORRADOR = { id: 't1', name: 'Copa', slug: 'copa', status: 'draft', organizer_id: 'o1', format: 'stroke_play', date_start: '2026-12-20' }
  const CON_SESION = { ...BASE, tournament: BORRADOR, authenticated: true, profile: { name: 'Ana', indice: 12.3 } }

  it.each([false, true])('muestra «Tu torneo está en borrador» con el link al panel (inscrito=%s)', (inscrito) => {
    estado.actual = { ...CON_SESION, esOrganizador: true, alreadyRegistered: inscrito }
    render(<UnirsePage />)
    expect(screen.getByText('Tu torneo está en borrador')).toBeTruthy()
    expect(screen.queryByText('Ya estás inscrito en este torneo')).toBeNull()
    expect(screen.getByRole('link', { name: 'Abrir inscripciones' }).getAttribute('href')).toBe('/organizador/copa/jugadores')
  })

  it('torneo ya abierto: el organizador inscrito ve «Ya estás inscrito», sin aviso de borrador (Fable E v3)', () => {
    estado.actual = {
      ...CON_SESION, tournament: { ...BORRADOR, status: 'open', date_start: '2099-12-20' }, esOrganizador: true, alreadyRegistered: true,
    }
    render(<UnirsePage />)
    expect(screen.getByText('Ya estás inscrito en este torneo')).toBeTruthy()
    expect(screen.queryByText('Tu torneo está en borrador')).toBeNull()
  })

  it('en borrador sin ser el organizador no hay link al panel: el aviso en tercera persona y «Volver a revisar»', () => {
    estado.actual = { ...CON_SESION, esOrganizador: false }
    render(<UnirsePage />)
    expect(screen.getByText('El organizador todavía no abre el torneo')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Abrir inscripciones' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Volver a revisar' })).toBeTruthy()
  })
})

// Tanda 1 LB Open: en un torneo de evento inscribe el comité. /unirse no ofrece inscribirse (antes inscribía igual).
describe('/torneo/[slug]/unirse · torneo de un evento (inscribe el comité)', () => {
  const ABIERTO = { id: 't1', name: 'Ryder', slug: 'copa', status: 'open', organizer_id: 'o1', format: 'match_play', date_start: '2099-12-10' }

  it.each([false, true])('«Te inscribe el comité» y «Ver el evento» a la portada, sin formulario ni «Inscribirme» (sesión=%s)', (sesion) => {
    estado.actual = { ...BASE, tournament: ABIERTO, authenticated: sesion, profile: sesion ? { name: 'Ana', indice: 12.3 } : null, comite: { portada: '/evento/lb-open' } }
    render(<UnirsePage />)
    expect(screen.getByText('Te inscribe el comité')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver el evento' }).getAttribute('href')).toBe('/evento/lb-open')
    expect(screen.queryByRole('button', { name: 'Inscribirme' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('el título es el torneo (no «Inscribirse al torneo»), una sola vez; «← Volver al torneo» de 44 px', () => {
    estado.actual = { ...BASE, tournament: ABIERTO, comite: { portada: '/evento/lb-open' } }
    render(<UnirsePage />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ryder')
    expect(screen.getAllByText('Ryder')).toHaveLength(1)
    expect(screen.queryByText('Inscribirse al torneo')).toBeNull()
    const volver = screen.getByRole('link', { name: /Volver al torneo/ }) as HTMLElement
    expect(volver.style.minHeight).toBe('44px')
    expect(volver.style.minWidth).toBe('44px')
  })

  it('sin poder leer si inscribe el comité: «No pudimos cargar…» con Reintentar, nunca «Te inscribe el comité»', () => {
    reintentarCarga.mockClear()
    estado.actual = { ...BASE, tournament: ABIERTO, comite: { portada: null, sinLectura: true } }
    render(<UnirsePage />)
    expect(screen.queryByText('Te inscribe el comité')).toBeNull()
    expect(screen.getByText('No pudimos cargar la inscripción')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reintentarCarga).toHaveBeenCalledTimes(1)
  })

  it('con la portada aún no pública: «Ver el torneo» a su ficha', () => {
    estado.actual = { ...BASE, tournament: ABIERTO, comite: { portada: null } }
    render(<UnirsePage />)
    expect(screen.getByRole('link', { name: 'Ver el torneo' }).getAttribute('href')).toBe('/torneo/copa')
  })

  it('ya inscrito por el comité: «Ya estás inscrito» (lo más útil para él)', () => {
    estado.actual = { ...BASE, tournament: ABIERTO, authenticated: true, profile: { name: 'Ana', indice: 12.3 }, alreadyRegistered: true, comite: { portada: '/evento/lb-open' } }
    render(<UnirsePage />)
    expect(screen.getByText('Ya estás inscrito en este torneo')).toBeTruthy()
    expect(screen.queryByText('Te inscribe el comité')).toBeNull()
  })

  // 13-dic: el día después del LB Open, el link de /unirse del Ryder (cerrado) seguía diciendo «Si juegas, ya estás
  // en la lista del comité», como si el torneo estuviera por jugarse. Cerrado manda sobre el aviso del comité.
  it.each([false, true])('torneo de evento ya cerrado: «inscripciones cerradas», nunca «Te inscribe el comité» (sesión=%s)', (sesion) => {
    estado.actual = {
      ...BASE, tournament: { ...ABIERTO, status: 'closed' }, authenticated: sesion,
      profile: sesion ? { name: 'Ana', indice: 12.3 } : null, comite: { portada: '/evento/lb-open' },
    }
    render(<UnirsePage />)
    expect(screen.queryByText('Te inscribe el comité')).toBeNull()
    expect(screen.getByText('Las inscripciones de este torneo están cerradas')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Inscribirme' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('torneo suelto (comite null): el formulario de siempre', () => {
    estado.actual = { ...BASE, tournament: ABIERTO, authenticated: true, profile: { name: 'Ana', indice: 12.3 }, comite: null }
    render(<UnirsePage />)
    expect(screen.getByRole('button', { name: 'Inscribirme' })).toBeTruthy()
  })
})
