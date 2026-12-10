'use client'

import { useCallback, useEffect, useState } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { DEFAULT_NEXT, sanitizeNext } from '@/lib/auth/login-url'
import {
  traducirErrorNuevaContrasena,
  validarNuevaContrasena,
  type ErrorNuevaContrasena,
} from '@/lib/auth/nueva-contrasena'

/**
 * - `verificando`: leyendo la sesión que dejó el enlace del correo.
 * - `sin-sesion`: el enlace venció, ya se usó o se abrió en otro navegador → pedir otro.
 * - `sin-conexion`: no se pudo leer la sesión por la red. NO es «el enlace no sirve»: con mala
 *   señal en el club el enlace sigue vigente y pedir otro gastaría el cupo de correos.
 * - `formulario`: puede escribir la contraseña nueva.
 * - `listo`: guardada; desde ahora entra con ella.
 */
export type EstadoNuevaContrasena = 'verificando' | 'sin-sesion' | 'sin-conexion' | 'formulario' | 'listo'

export function useNuevaContrasena() {
  const [estado, setEstado] = useState<EstadoNuevaContrasena>('verificando')
  const [email, setEmail] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<ErrorNuevaContrasena | null>(null)

  const [volverA, setVolverA] = useState(DEFAULT_NEXT)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vigente = true
    createClient().auth.getUser()
      .then(({ data, error: err }) => {
        if (!vigente) return
        // Desde Perfil se llega con ?next=/perfil: «Continuar» vuelve ahí. Saneado: nunca sale del sitio.
        setVolverA(sanitizeNext(new URLSearchParams(window.location.search).get('next')))
        if (err && isAuthRetryableFetchError(err)) { setEstado('sin-conexion'); return }
        if (err || !data.user) { setEstado('sin-sesion'); return }
        setEmail(data.user.email ?? null)
        setEstado('formulario')
      })
      .catch(() => { if (vigente) setEstado('sin-conexion') })
    return () => { vigente = false }
  }, [intento])

  const reintentar = useCallback(() => {
    setEstado('verificando')
    setIntento((n) => n + 1)
  }, [])

  const guardar = async () => {
    if (guardando) return
    const invalido = validarNuevaContrasena(password, confirmacion)
    if (invalido) { setError(invalido); return }
    setError(null)
    setGuardando(true)
    try {
      const { error: err } = await createClient().auth.updateUser({ password })
      if (err) {
        const traducido = traducirErrorNuevaContrasena(err)
        if (traducido.campo === null) void captureError(err, { context: 'auth.nueva-contrasena', level: 'warning' })
        setError(traducido)
        return
      }
      setPassword('')
      setConfirmacion('')
      setEstado('listo')
    } catch (err) {
      // La red puede lanzar en vez de devolver { error }: sin esto el botón quedaba en «Guardando…».
      void captureError(err, { context: 'auth.nueva-contrasena.red', level: 'warning' })
      setError({ campo: null, mensaje: 'Sin conexión. Revisa tu internet e intenta de nuevo.' })
    } finally {
      setGuardando(false)
    }
  }

  const cambiarPassword = (valor: string) => {
    setPassword(valor)
    if (error?.campo === 'password') setError(null)
  }
  const cambiarConfirmacion = (valor: string) => {
    setConfirmacion(valor)
    if (error?.campo === 'confirmacion') setError(null)
  }

  return { estado, email, volverA, reintentar, password, confirmacion, guardando, error, cambiarPassword, cambiarConfirmacion, guardar }
}
