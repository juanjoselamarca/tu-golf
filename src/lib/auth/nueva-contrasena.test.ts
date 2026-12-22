import { describe, it, expect } from 'vitest'
import { AuthApiError, AuthSessionMissingError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { PASSWORD_MIN_LENGTH } from './register-errors'
import { CONTRASENAS_NO_COINCIDEN, traducirErrorNuevaContrasena, validarNuevaContrasena } from './nueva-contrasena'

describe('validarNuevaContrasena', () => {
  const valida = 'x'.repeat(PASSWORD_MIN_LENGTH)

  it('acepta el mínimo exacto si las dos coinciden', () => {
    expect(validarNuevaContrasena(valida, valida)).toBeNull()
  })

  it('una corta va al campo de la contraseña, aunque coincidan', () => {
    const corta = 'x'.repeat(PASSWORD_MIN_LENGTH - 1)
    expect(validarNuevaContrasena(corta, corta)?.campo).toBe('password')
  })

  it('si no coinciden, el aviso va bajo la confirmación', () => {
    expect(validarNuevaContrasena(valida, `${valida}y`)).toBe(CONTRASENAS_NO_COINCIDEN)
  })

  it('confirmación vacía no pasa', () => {
    expect(validarNuevaContrasena(valida, '')).toBe(CONTRASENAS_NO_COINCIDEN)
  })
})

describe('traducirErrorNuevaContrasena', () => {
  const api = (code: string, status = 422) => new AuthApiError('x', status, code)

  it('sin sesión (enlace vencido o abierto en otro navegador) → pedir otro enlace', () => {
    expect(traducirErrorNuevaContrasena(new AuthSessionMissingError()).campo).toBe('enlace')
    expect(traducirErrorNuevaContrasena(api('session_not_found', 403)).campo).toBe('enlace')
  })

  it('cambio seguro con sesión vieja (desde el perfil) → pedir enlace al correo', () => {
    expect(traducirErrorNuevaContrasena(api('reauthentication_needed', 400)).campo).toBe('enlace')
  })

  it('la misma contraseña de antes va al campo, no como error genérico', () => {
    const r = traducirErrorNuevaContrasena(api('same_password'))
    expect(r.campo).toBe('password')
    expect(r.mensaje).toMatch(/actual/)
  })

  it('contraseña filtrada (HIBP) lo dice tal cual', () => {
    const r = traducirErrorNuevaContrasena(new AuthWeakPasswordError('weak', 422, ['pwned']))
    expect(r).toEqual({ campo: 'password', mensaje: expect.stringMatching(/filtraciones/) })
  })

  it('demasiados intentos y lo desconocido quedan como aviso general', () => {
    expect(traducirErrorNuevaContrasena(api('over_request_rate_limit', 429)).campo).toBeNull()
    expect(traducirErrorNuevaContrasena(api('unexpected_failure', 500)).campo).toBeNull()
  })
})
