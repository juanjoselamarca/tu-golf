import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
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

  // Revisión Fable: con mala señal en el club decía «El enlace ya no sirve» a un enlace vigente.
  it('sin red al leer la sesión NO dice que el enlace venció: ofrece reintentar', async () => {
    getUser.mockRejectedValueOnce(new Error('Failed to fetch'))
    const { result } = renderHook(() => useNuevaContrasena())
    await waitFor(() => expect(result.current.estado).toBe('sin-conexion'))
    act(() => { result.current.reintentar() })
    await waitFor(() => expect(result.current.estado).toBe('formulario'))
  })

  it('error de red devuelto por supabase-js (no lanzado) también es sin conexión', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) })
    const { result } = renderHook(() => useNuevaContrasena())
    await waitFor(() => expect(result.current.estado).toBe('sin-conexion'))
  })

  it('«Continuar» vuelve a la ruta interna de ?next y nunca a un sitio externo', async () => {
    window.history.replaceState(null, '', '/auth/nueva-contrasena?next=%2Fperfil')
    const a = await listoParaEscribir()
    expect(a.result.current.volverA).toBe('/perfil')
    a.unmount()
    window.history.replaceState(null, '', '/auth/nueva-contrasena?next=https%3A%2F%2Fphishing.example')
    const b = await listoParaEscribir()
    expect(b.result.current.volverA).toBe('/dashboard')
    window.history.replaceState(null, '', '/')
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
