// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const auth = vi.hoisted(() => ({ user: null as { id: string } | null, loading: false }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))

import InvitacionACrear, { COPY_INVITACION_A_CREAR, DESTINO_TRAS_CREAR_CUENTA } from './InvitacionACrear'

afterEach(() => { cleanup(); auth.user = null; auth.loading = false })

describe('InvitacionACrear', () => {
  it('sin sesión invita a crear cuenta y, al registrarse, lo lleva a armar su ronda', () => {
    render(<InvitacionACrear />)
    expect(screen.getByRole('heading', { name: COPY_INVITACION_A_CREAR.titulo })).toBeTruthy()
    expect(screen.getByText(COPY_INVITACION_A_CREAR.linea)).toBeTruthy()
    const boton = screen.getByRole('link', { name: COPY_INVITACION_A_CREAR.boton })
    expect(boton.getAttribute('href')).toBe(`/register?next=${encodeURIComponent(DESTINO_TRAS_CREAR_CUENTA)}`)
  })

  it('el copy es el que eligió Juanjo', () => {
    expect(COPY_INVITACION_A_CREAR).toEqual({
      titulo: 'Tu ronda, en vivo',
      linea: 'Arma tu ronda y que la sigan en vivo.',
      boton: 'Crear cuenta gratis',
    })
  })

  it('con sesión no se muestra', () => {
    auth.user = { id: 'u1' }
    const { container } = render(<InvitacionACrear />)
    expect(container.firstChild).toBeNull()
  })

  it('mientras la sesión se confirma no se pinta: quien tiene cuenta nunca la ve parpadear', () => {
    auth.loading = true
    const { container } = render(<InvitacionACrear />)
    expect(container.firstChild).toBeNull()
  })
})
