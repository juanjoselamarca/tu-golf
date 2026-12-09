/**
 * SesionDelInicio: la marca `<html data-sesion>` sigue a AuthContext cuando ya sabe la sesión, y mientras carga no
 * toca la pista del script (si no, el logueado vería «Crear cuenta gratis» un instante).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import SesionDelInicio from './SesionDelInicio'
import { ATRIBUTO_SESION } from '@/lib/auth/pista-de-sesion'

let auth: { user: { id: string } | null; loading: boolean } = { user: null, loading: true }
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))

const html = () => document.documentElement

describe('SesionDelInicio', () => {
  afterEach(() => html().removeAttribute(ATRIBUTO_SESION))

  it('con sesión confirmada marca <html data-sesion>', () => {
    auth = { user: { id: 'u1' }, loading: false }
    render(<SesionDelInicio />)
    expect(html().hasAttribute(ATRIBUTO_SESION)).toBe(true)
  })

  it('sin sesión y sin cookie quita la marca (sesión cerrada: Supabase borró la cookie)', () => {
    html().setAttribute(ATRIBUTO_SESION, '')
    auth = { user: null, loading: false }
    render(<SesionDelInicio />)
    expect(html().hasAttribute(ATRIBUTO_SESION)).toBe(false)
  })

  it('sin sesión pero con la cookie todavía (sin red, token vencido) deja la marca: nunca «Crear cuenta» al logueado', () => {
    const cookie = 'sb-abc-auth-token=base64-xyz'
    document.cookie = `${cookie}; path=/`
    try {
      html().setAttribute(ATRIBUTO_SESION, '')
      auth = { user: null, loading: false }
      render(<SesionDelInicio />)
      expect(html().hasAttribute(ATRIBUTO_SESION)).toBe(true)
    } finally {
      document.cookie = 'sb-abc-auth-token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
    }
  })

  it('mientras carga no toca la pista del script', () => {
    html().setAttribute(ATRIBUTO_SESION, '')
    auth = { user: null, loading: true }
    render(<SesionDelInicio />)
    expect(html().hasAttribute(ATRIBUTO_SESION)).toBe(true)
  })

  it('el HTML del servidor trae el script de la pista; al montar en el cliente no se emite', () => {
    auth = { user: null, loading: true }
    expect(renderToString(<SesionDelInicio />)).toContain('<script>')
    const { container } = render(<SesionDelInicio />)
    expect(container.querySelector('script')).toBeNull()
  })
})
