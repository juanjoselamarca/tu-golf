import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { AuthApiError } from '@supabase/supabase-js'
import { useNuevaContrasena } from './useNuevaContrasena'

const getUser = vi.hoisted(() => vi.fn())
const updateUser = vi.hoisted(() => vi.fn())
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({ auth: { getUser, updateUser } }) }))

const CLAVE = 'birdie-en-el-18'

beforeEach(() => {
  vi.clearAllMocks()
  getUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'socio@club.cl' } }, error: null })
  updateUser.mockResolvedValue({ data: {}, error: null })
})

async function listoParaEscribir() {
  const hook = renderHook(() => useNuevaContrasena())
  await waitFor(() => expect(hook.result.current.estado).toBe('formulario'))
  return hook
}

describe('useNuevaContrasena', () => {
  it('con la sesión del enlace muestra el formulario y el correo de la cuenta', async () => {
    const { result } = await listoParaEscribir()
    expect(result.current.email).toBe('socio@club.cl')
  })

  it('sin sesión (enlace vencido) no muestra un formulario que fallaría: pide otro enlace', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    const { result } = renderHook(() => useNuevaContrasena())
    await waitFor(() => expect(result.current.estado).toBe('sin-sesion'))
  })

  it('si leer la sesión lanza (sin red), cae en pedir otro enlace y no se queda cargando', async () => {
    getUser.mockRejectedValue(new Error('Failed to fetch'))
    const { result } = renderHook(() => useNuevaContrasena())
    await waitFor(() => expect(result.current.estado).toBe('sin-sesion'))
  })

  it('guarda la contraseña y termina en listo', async () => {
    const { result } = await listoParaEscribir()
    act(() => { result.current.cambiarPassword(CLAVE); result.current.cambiarConfirmacion(CLAVE) })
    await act(async () => { await result.current.guardar() })
    expect(updateUser).toHaveBeenCalledWith({ password: CLAVE })
    expect(result.current.estado).toBe('listo')
    expect(result.current.password).toBe('')
  })

  it('si no coinciden, no llama a Supabase', async () => {
    const { result } = await listoParaEscribir()
    act(() => { result.current.cambiarPassword(CLAVE); result.current.cambiarConfirmacion(`${CLAVE}x`) })
    await act(async () => { await result.current.guardar() })
    expect(updateUser).not.toHaveBeenCalled()
    expect(result.current.error?.campo).toBe('confirmacion')
  })

  it('corregir el campo con error borra su aviso', async () => {
    const { result } = await listoParaEscribir()
    act(() => { result.current.cambiarPassword(CLAVE); result.current.cambiarConfirmacion('otra') })
    await act(async () => { await result.current.guardar() })
    act(() => { result.current.cambiarConfirmacion(CLAVE) })
    expect(result.current.error).toBeNull()
  })

  it('error de Supabase conocido: queda en el formulario con el mensaje, sin reportarlo', async () => {
    updateUser.mockResolvedValue({ data: {}, error: new AuthApiError('same', 422, 'same_password') })
    const { result } = await listoParaEscribir()
    act(() => { result.current.cambiarPassword(CLAVE); result.current.cambiarConfirmacion(CLAVE) })
    await act(async () => { await result.current.guardar() })
    expect(result.current.estado).toBe('formulario')
    expect(result.current.error?.campo).toBe('password')
    expect(result.current.guardando).toBe(false)
    expect(captureError).not.toHaveBeenCalled()
  })

  it('error desconocido se reporta', async () => {
    updateUser.mockResolvedValue({ data: {}, error: new AuthApiError('boom', 500, 'unexpected_failure') })
    const { result } = await listoParaEscribir()
    act(() => { result.current.cambiarPassword(CLAVE); result.current.cambiarConfirmacion(CLAVE) })
    await act(async () => { await result.current.guardar() })
    expect(result.current.error?.campo).toBeNull()
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('si la red lanza, el botón no queda pegado en «Guardando…»', async () => {
    updateUser.mockRejectedValue(new Error('Failed to fetch'))
    const { result } = await listoParaEscribir()
    act(() => { result.current.cambiarPassword(CLAVE); result.current.cambiarConfirmacion(CLAVE) })
    await act(async () => { await result.current.guardar() })
    expect(result.current.guardando).toBe(false)
    expect(result.current.error?.mensaje).toMatch(/conexión/)
  })
})
