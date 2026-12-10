'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import {
  traducirErrorNuevaContrasena,
  validarNuevaContrasena,
  type ErrorNuevaContrasena,
} from '@/lib/auth/nueva-contrasena'

/**
 * - `verificando`: leyendo la sesión que dejó el enlace del correo.
 * - `sin-sesion`: el enlace venció, ya se usó o se abrió en otro navegador → pedir otro.
 * - `formulario`: puede escribir la contraseña nueva.
 * - `listo`: guardada; desde ahora entra con ella.
 */
export type EstadoNuevaContrasena = 'verificando' | 'sin-sesion' | 'formulario' | 'listo'

export function useNuevaContrasena() {
  const [estado, setEstado] = useState<EstadoNuevaContrasena>('verificando')
  const [email, setEmail] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<ErrorNuevaContrasena | null>(null)

  useEffect(() => {
    let vigente = true
    createClient().auth.getUser()
      .then(({ data, error: err }) => {
        if (!vigente) return
        if (err || !data.user) { setEstado('sin-sesion'); return }
        setEmail(data.user.email ?? null)
        setEstado('formulario')
      })
      .catch(() => { if (vigente) setEstado('sin-sesion') })
    return () => { vigente = false }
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

  return { estado, email, password, confirmacion, guardando, error, cambiarPassword, cambiarConfirmacion, guardar }
}
