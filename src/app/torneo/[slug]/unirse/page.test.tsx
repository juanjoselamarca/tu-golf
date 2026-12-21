// @vitest-environment jsdom
// LB-13: con el torneo en borrador, /unirse dice «El organizador todavía no abre el torneo»; nunca «no existe»,
// una pantalla vacía ni el «← Volver al torneo» (la ficha de un borrador no es pública).
import { describe, it, expect, vi } from 'vitest'
import { fechaHoyChile } from '@/golf/tournament-live-status'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { RUTA_EDITAR_INDICE } from '@/lib/rutas'

vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'copa' }) }))
const reintentarCarga = vi.fn()
const estado = vi.hoisted(() => ({ actual: {} as Record<string, unknown> }))
vi.mock('./hooks/useInscripcionTorneo', () => ({ useInscripcionTorneo: () => estado.actual }))

import UnirsePage from './page'

const BASE = {
  loading: false, tournament: null, invitacion: { equipos: null }, profile: null, alreadyRegistered: false, capacity: null,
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

  // Revisión Fable: en juego (in_progress) el jugador del evento sigue viendo el aviso del comité, no «cerradas».
  it('torneo de evento en juego hoy: sigue «Te inscribe el comité»', () => {
    const hoy = fechaHoyChile(new Date())
    estado.actual = { ...BASE, tournament: { ...ABIERTO, status: 'in_progress', date_start: hoy, date_end: null }, comite: { portada: '/evento/lb-open' } }
    render(<UnirsePage />)
    expect(screen.getByText('Te inscribe el comité')).toBeTruthy()
    expect(screen.queryByText('Las inscripciones de este torneo están cerradas')).toBeNull()
  })

  it.each([false, true])('torneo de evento open con la fecha ya pasada: «La fecha de este torneo ya pasó» (sesión=%s)', (sesion) => {
    estado.actual = {
      ...BASE, tournament: { ...ABIERTO, status: 'open', date_start: '2020-01-04', date_end: null }, authenticated: sesion,
      profile: sesion ? { name: 'Ana', indice: 12.3 } : null, comite: { portada: '/evento/lb-open' },
    }
    render(<UnirsePage />)
    expect(screen.queryByText('Te inscribe el comité')).toBeNull()
    expect(screen.getByText('La fecha de este torneo ya pasó')).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('torneo de evento en juego y sin lectura del comité: no ofrece «Reintentar» inútil, manda «cerradas»', () => {
    const hoy = fechaHoyChile(new Date())
    estado.actual = { ...BASE, tournament: { ...ABIERTO, status: 'in_progress', date_start: hoy, date_end: null }, comite: { portada: null, sinLectura: true } }
    render(<UnirsePage />)
    expect(screen.queryByText('No pudimos cargar la inscripción')).toBeNull()
    expect(screen.getByText('Las inscripciones de este torneo están cerradas')).toBeTruthy()
  })

  it('torneo de evento cerrado y sin lectura del comité: manda «cerradas», no el error de carga', () => {
    estado.actual = { ...BASE, tournament: { ...ABIERTO, status: 'closed' }, comite: { portada: null, sinLectura: true } }
    render(<UnirsePage />)
    expect(screen.getByText('Las inscripciones de este torneo están cerradas')).toBeTruthy()
    expect(screen.queryByText('No pudimos cargar la inscripción')).toBeNull()
  })

  it('torneo suelto (comite null): el formulario de siempre', () => {
    estado.actual = { ...BASE, tournament: ABIERTO, authenticated: true, profile: { name: 'Ana', indice: 12.3 }, comite: null }
    render(<UnirsePage />)
    expect(screen.getByRole('button', { name: 'Inscribirme' })).toBeTruthy()
  })
})

// PR 10 del v4: la invitación (pantalla 5) encima de cada estado; la lógica de inscripción no cambia.
describe('/torneo/[slug]/unirse · invitación v4', () => {
  const T = { id: 't2', name: 'Copa del Club', slug: 'copa', status: 'open', organizer_id: 'o1', format: 'stroke_play', formato_juego: null, modo_juego: 'neto', date_start: '2099-12-20', date_end: null, course_name: 'C.G. Los Leones', courses: null }
  const CON_SESION = { ...BASE, tournament: T, authenticated: true, profile: { name: 'Jugador 1', indice: 12.3 }, capacity: { full: false, maxPlayers: 12, approved: 8 } }

  it('el nombre del torneo es el h1, con la tabla y el pie «Inscribirme»', () => {
    estado.actual = { ...CON_SESION, invitacion: { equipos: null } }
    render(<UnirsePage />)
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Copa del Club'])
    expect(screen.queryByText('Organiza')).toBeNull()
    expect(screen.getByTestId('pie-inscripcion')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Inscribirme' })).toBeTruthy()
  })

  it('torneo completo: la tabla sigue, el aviso va entre la cabeza y la tabla, y no hay «Inscribirme»', () => {
    estado.actual = { ...CON_SESION, capacity: { full: true, maxPlayers: 12, approved: 12 } }
    render(<UnirsePage />)
    const aviso = screen.getByText('Torneo completo')
    expect(screen.getByTestId('ficha-invitacion')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Inscribirme' })).toBeNull()
    const h1 = screen.getByRole('heading', { level: 1 })
    const tabla = document.querySelector('dl') as HTMLElement
    expect(h1.compareDocumentPosition(aviso) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(aviso.compareDocumentPosition(tabla) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each([
    ['ya inscrito', { alreadyRegistered: true }, 'Ya estás inscrito en este torneo'],
    ['sin índice', { profile: { name: 'Jugador 1', indice: null } }, 'Necesitas tu índice de handicap'],
  ])('%s: el aviso va antes de la tabla', (_n, extra, texto) => {
    estado.actual = { ...CON_SESION, ...extra }
    render(<UnirsePage />)
    const tabla = document.querySelector('dl') as HTMLElement
    expect(screen.getByText(texto).compareDocumentPosition(tabla) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('sin índice: aviso corto (sin prometer RUT) y «Cargar mi índice» a la edición del índice, sin «Inscribirme»', () => {
    estado.actual = { ...CON_SESION, profile: { name: 'Jugador 1', indice: null } }
    render(<UnirsePage />)
    expect(screen.getByText('Sin índice registrado')).toBeTruthy()
    expect(screen.getByText('Cárgalo en tu perfil y vuelve a este link.')).toBeTruthy()
    expect(screen.queryByText(/RUT/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Cargar mi índice' }).getAttribute('href')).toBe(RUTA_EDITAR_INDICE)
    expect(screen.queryByRole('button', { name: 'Inscribirme' })).toBeNull()
  })

  it('un error al inscribirse va DENTRO del pie fijo, sobre el botón (el pie no lo tapa)', () => {
    estado.actual = { ...CON_SESION, error: 'No pudimos confirmar tu inscripción.' }
    render(<UnirsePage />)
    const alertas = screen.getAllByRole('alert')
    expect(alertas).toHaveLength(1)
    const pie = screen.getByTestId('pie-inscripcion')
    expect(pie.contains(alertas[0])).toBe(true)
    const boton = within(pie).getByRole('button', { name: 'Inscribirme' })
    expect(alertas[0].compareDocumentPosition(boton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('un error en un estado sin pie va junto al aviso, una sola vez', () => {
    estado.actual = { ...CON_SESION, alreadyRegistered: true, error: 'Algo falló.' }
    render(<UnirsePage />)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByTestId('aviso-de-la-invitacion').contains(screen.getByRole('alert'))).toBe(true)
  })

  it('invitado sin sesión: el error va sobre «Inscribirme como invitado», una sola vez', () => {
    estado.actual = {
      ...CON_SESION, authenticated: false, profile: null, error: 'Ese nombre ya está inscrito.',
      teeDelInvitado: { courseTees: [], teeId: null, onTee: () => {} },
    }
    render(<UnirsePage />)
    const alertas = screen.getAllByRole('alert')
    expect(alertas).toHaveLength(1)
    const boton = screen.getByRole('button', { name: 'Inscribirme como invitado' })
    expect(alertas[0].compareDocumentPosition(boton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(boton.parentElement?.contains(alertas[0])).toBe(true)
  })
})
