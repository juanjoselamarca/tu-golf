// @vitest-environment jsdom
// Contrato: cada estado del torneo muestra la salida que sirve, nunca un formulario que el backend rechaza.
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { InscripcionSinSesion, COPY_ACCESO_PERDIDO, queVeElInvitado } from './InscripcionSinSesion'

const SIN_CUPO = { full: false, maxPlayers: null, approved: 3 }

function pintar(props: Partial<Parameters<typeof InscripcionSinSesion>[0]> = {}) {
  const onReintentar = vi.fn()
  const utils = render(
    <InscripcionSinSesion
      slug="copa"
      motivoCerrado={null}
      capacity={SIN_CUPO}
      guestName=""
      onGuestName={() => {}}
      guestHandicap=""
      onGuestHandicap={() => {}}
      teeDelInvitado={{ courseTees: [], teeId: null, onTee: () => {} }}
      guestJoining={false}
      onJoin={() => {}}
      onReintentar={onReintentar}
      {...props}
    />,
  )
  return { ...utils, onReintentar }
}

const formularioInvitado = () => screen.queryByLabelText(/Tu nombre/)
const linkSesion = () => screen.getByRole('link', { name: /Iniciar sesión/ }) as HTMLAnchorElement

describe('InscripcionSinSesion', () => {
  // Fable #833 v2 P2-4: ya inscrito con el acceso perdido, el formulario sólo servía para inscribirse dos veces.
  it('acceso de invitado perdido: sin formulario, sólo "Ver el torneo"', () => {
    pintar({ accesoPerdido: true })
    expect(formularioInvitado()).toBeNull()
    expect(screen.getByText(COPY_ACCESO_PERDIDO.titulo)).toBeTruthy()
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/torneo/copa'])
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('cupo lleno: "Torneo completo" con el cupo real, sin formulario', () => {
    pintar({ capacity: { full: true, maxPlayers: 24, approved: 24 } })
    expect(formularioInvitado()).toBeNull()
    expect(screen.getByText('Torneo completo')).toBeTruthy()
    expect(screen.getByText(/cupo de 24 jugadores/)).toBeTruthy()
  })

  it('torneo cerrado o en borrador: aviso honesto con link al leaderboard', () => {
    pintar({ motivoCerrado: 'cerrado' })
    expect(formularioInvitado()).toBeNull()
    expect(screen.getByText('Las inscripciones de este torneo están cerradas')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Ver leaderboard/ })).toBeTruthy()
  })

  it('con cupo: el formulario de invitado, con la opción de iniciar sesión', () => {
    pintar()
    expect(formularioInvitado()).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Inscribirme como invitado' })).toBeTruthy()
    expect(linkSesion()).toBeTruthy()
  })

  it('queVeElInvitado: acceso perdido > cerrado > completo > formulario', () => {
    const LLENO = { full: true, maxPlayers: 12, approved: 12 }
    expect(queVeElInvitado({ accesoPerdido: true, motivoCerrado: 'cerrado', capacity: LLENO })).toBe('acceso-perdido')
    expect(queVeElInvitado({ accesoPerdido: false, motivoCerrado: 'fecha_vencida', capacity: LLENO })).toBe('cerrado')
    expect(queVeElInvitado({ accesoPerdido: false, motivoCerrado: null, capacity: LLENO })).toBe('completo')
    expect(queVeElInvitado({ accesoPerdido: false, motivoCerrado: null, capacity: SIN_CUPO })).toBe('formulario')
    expect(queVeElInvitado({ accesoPerdido: false, motivoCerrado: null, capacity: null })).toBe('formulario')
  })
})
