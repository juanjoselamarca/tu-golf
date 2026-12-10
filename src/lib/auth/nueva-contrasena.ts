import { isAuthWeakPasswordError, isAuthSessionMissingError, type AuthError } from '@supabase/supabase-js'
import { PASSWORD_MIN_LENGTH, PASSWORD_TOO_SHORT } from './register-errors'

/**
 * Crear una contraseña nueva — FUENTE ÚNICA de la ruta, la validación y los mensajes.
 *
 * Por qué existe (10-dic-2026): el enlace de «¿Olvidaste tu contraseña?» dejaba al usuario
 * con la sesión abierta en /perfil, pero en ninguna parte de la app se podía escribir la
 * contraseña nueva. Volvía a quedar afuera la vez siguiente; un usuario real terminó
 * creándose otra cuenta con Google.
 *
 * Bajo /auth/: el proxy no la protege (la pantalla resuelve sola el caso sin sesión) y
 * `loginUrl` no la usa como destino de vuelta.
 */
export const RUTA_NUEVA_CONTRASENA = '/auth/nueva-contrasena'

/** Pantalla de enlace fallido. `?origen=recuperar` le cambia el mensaje y el botón principal. */
export const RUTA_ERROR_DE_ENLACE = '/auth/auth-code-error'
export const ORIGEN_RECUPERAR = { clave: 'origen', valor: 'recuperar' } as const

export function rutaErrorDeEnlace(esRecuperacion: boolean): string {
  return esRecuperacion ? `${RUTA_ERROR_DE_ENLACE}?${ORIGEN_RECUPERAR.clave}=${ORIGEN_RECUPERAR.valor}` : RUTA_ERROR_DE_ENLACE
}

export type ErrorNuevaContrasena = {
  /** `password`/`confirmacion`: va bajo ese campo. `enlace`: la sesión no sirve, hay que pedir otro enlace. */
  campo: 'password' | 'confirmacion' | 'enlace' | null
  mensaje: string
}

export const CONTRASENAS_NO_COINCIDEN: ErrorNuevaContrasena = {
  campo: 'confirmacion',
  mensaje: 'Las contraseñas no coinciden.',
}

/** Validación local, antes de llamar a Supabase. `null` = se puede guardar. */
export function validarNuevaContrasena(password: string, confirmacion: string): ErrorNuevaContrasena | null {
  if (password.length < PASSWORD_MIN_LENGTH) return { campo: 'password', mensaje: PASSWORD_TOO_SHORT.body }
  if (password !== confirmacion) return CONTRASENAS_NO_COINCIDEN
  return null
}

/** Mensaje para el usuario según el error de `auth.updateUser({ password })`. */
export function traducirErrorNuevaContrasena(error: AuthError): ErrorNuevaContrasena {
  if (isAuthSessionMissingError(error) || error.code === 'session_not_found' || error.code === 'session_expired' || error.code === 'refresh_token_not_found') {
    return { campo: 'enlace', mensaje: 'El enlace venció o ya se usó. Pide uno nuevo para crear tu contraseña.' }
  }
  // «Cambio seguro de contraseña» de Supabase: con una sesión de más de 24 h pide volver a
  // verificar el correo. El enlace de recuperación trae una sesión nueva, así que esto solo
  // aparece al cambiarla desde el perfil.
  if (error.code === 'reauthentication_needed' || error.code === 'reauthentication_not_valid') {
    return { campo: 'enlace', mensaje: 'Por seguridad, confirma que eres tú con un enlace a tu correo.' }
  }
  if (error.code === 'same_password') {
    return { campo: 'password', mensaje: 'Esa es tu contraseña actual. Elige una distinta.' }
  }
  if (isAuthWeakPasswordError(error)) {
    if (error.reasons.includes('pwned')) {
      return { campo: 'password', mensaje: 'Esa contraseña aparece en filtraciones conocidas. Elige otra.' }
    }
    return { campo: 'password', mensaje: PASSWORD_TOO_SHORT.body }
  }
  if (error.code === 'over_request_rate_limit' || error.status === 429) {
    return { campo: null, mensaje: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.' }
  }
  return { campo: null, mensaje: 'No pudimos guardar tu contraseña. Intenta de nuevo.' }
}
