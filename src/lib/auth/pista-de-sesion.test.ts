import { describe, it, expect, afterEach } from 'vitest'
import { hayCookieDeSesion, SCRIPT_PISTA_DE_SESION, ATRIBUTO_SESION } from './pista-de-sesion'

describe('hayCookieDeSesion', () => {
  it('cookie entera de @supabase/ssr', () => {
    expect(hayCookieDeSesion('sb-hoswfwhvcgqlqdmzpnce-auth-token=base64-eyJ')).toBe(true)
  })
  it('cookie en trozos (.0, .1) y entre otras cookies', () => {
    expect(hayCookieDeSesion('ph_x=1; sb-abc-auth-token.0=base64-eyJ; sb-abc-auth-token.1=xyz')).toBe(true)
  })
  it('sin cookie de sesión: no', () => {
    expect(hayCookieDeSesion('')).toBe(false)
    expect(hayCookieDeSesion('golfers-theme=dark; ph_abc_posthog=%7B%7D')).toBe(false)
  })
  it('el code-verifier de PKCE (sin sesión todavía) no cuenta', () => {
    expect(hayCookieDeSesion('sb-abc-auth-token-code-verifier=abc')).toBe(false)
  })
  it('una cookie vacía (borrada) no cuenta', () => {
    expect(hayCookieDeSesion('sb-abc-auth-token=; otra=1')).toBe(false)
  })
})

describe('SCRIPT_PISTA_DE_SESION', () => {
  afterEach(() => {
    document.documentElement.removeAttribute(ATRIBUTO_SESION)
    document.cookie = 'sb-abc-auth-token=; max-age=0'
  })

  it('con cookie de sesión marca <html data-sesion>', () => {
    document.cookie = 'sb-abc-auth-token=base64-eyJ'
    new Function(SCRIPT_PISTA_DE_SESION)()
    expect(document.documentElement.hasAttribute(ATRIBUTO_SESION)).toBe(true)
  })

  it('sin cookie no marca nada', () => {
    new Function(SCRIPT_PISTA_DE_SESION)()
    expect(document.documentElement.hasAttribute(ATRIBUTO_SESION)).toBe(false)
  })
})
