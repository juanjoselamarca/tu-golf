// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

const fetchTarjetas = vi.fn()
vi.mock('@/lib/supabase', () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: 'u-org' } } } }) } }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/tournaments/tarjetas-de-grupo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/tournaments/tarjetas-de-grupo')>()),
  fetchTarjetasDeGrupo: (...a: unknown[]) => fetchTarjetas(...a),
}))

const leerNombres = vi.fn()
vi.mock('@/lib/data/tournaments/nombres-de-anotadores', () => ({ leerNombresDeAnotadores: (...a: unknown[]) => leerNombres(...a) }))

import { useTarjetasDeGrupo } from './useTarjetasDeGrupo'

const t1: TarjetaDeGrupo = {
  grupoId: 'g1', nombre: 'Grupo 1', teeTime: null, rondaId: 'r1', codigo: 'ABC', cerrada: false, esDemo: false,
  jugadores: ['Juan'], cuentas: [{ userId: 'u-juan', nombre: 'Juan' }], cuentasDeLaSalida: [{ userId: 'u-juan', nombre: 'Juan', grupo: null }], formatoJuego: 'scramble', adminMode: false, anotador: null,
}

beforeEach(() => { fetchTarjetas.mockReset(); leerNombres.mockReset() })

describe('useTarjetasDeGrupo', () => {
  it('aplicarAnotador cambia solo esa tarjeta, en modo anotador', async () => {
    fetchTarjetas.mockResolvedValue([t1, { ...t1, grupoId: 'g2' }])
    const { result } = renderHook(() => useTarjetasDeGrupo('t1'))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    act(() => result.current.aplicarAnotador('g1', 'u-juan'))
    const l = result.current.lectura
    if (l.estado !== 'listo') throw new Error('no listo')
    expect(l.tarjetas[0]).toMatchObject({ adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' } })
    expect(l.tarjetas[1]).toMatchObject({ adminMode: false, anotador: null })
  })

  it('refrescar no pasa por Cargando y, si falla, deja la lista como estaba', async () => {
    fetchTarjetas.mockResolvedValueOnce([t1])
    const { result } = renderHook(() => useTarjetasDeGrupo('t1'))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    let soltar: (v: unknown) => void = () => {}
    fetchTarjetas.mockReturnValueOnce(new Promise((r) => { soltar = r }))
    act(() => result.current.refrescar())
    expect(result.current.lectura.estado).toBe('listo')
    await act(async () => { soltar([{ ...t1, adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' } }]) })
    await waitFor(() => expect(result.current.lectura).toMatchObject({ tarjetas: [{ anotador: { userId: 'u-juan' } }] }))
    fetchTarjetas.mockRejectedValueOnce(new Error('sin señal'))
    act(() => result.current.refrescar())
    await new Promise((r) => setTimeout(r, 0))
    expect(result.current.lectura).toMatchObject({ estado: 'listo', tarjetas: [{ anotador: { userId: 'u-juan' } }] })
  })

  it('una recarga silenciosa leída antes del cambio no pisa el anotador pintado: se descarta y se relee', async () => {
    fetchTarjetas.mockResolvedValueOnce([t1])
    const { result } = renderHook(() => useTarjetasDeGrupo('t1'))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    let soltarVieja: (v: unknown) => void = () => {}
    fetchTarjetas.mockReturnValueOnce(new Promise((r) => { soltarVieja = r }))
    act(() => result.current.refrescar())
    act(() => result.current.aplicarAnotador('g1', 'u-juan'))
    // La relectura (salió después del cambio) trae el anotador nuevo.
    fetchTarjetas.mockResolvedValueOnce([{ ...t1, adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' } }])
    await act(async () => { soltarVieja([t1]) })
    expect(result.current.lectura).toMatchObject({ estado: 'listo', tarjetas: [{ adminMode: true, anotador: { userId: 'u-juan' } }] })
    await waitFor(() => expect(fetchTarjetas).toHaveBeenCalledTimes(3))
    await new Promise((r) => setTimeout(r, 0))
    expect(result.current.lectura).toMatchObject({ estado: 'listo', tarjetas: [{ adminMode: true, anotador: { userId: 'u-juan' } }] })
  })

  it('reintentar sí muestra Cargando', async () => {
    fetchTarjetas.mockResolvedValue([t1])
    const { result } = renderHook(() => useTarjetasDeGrupo('t1'))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    fetchTarjetas.mockReturnValueOnce(new Promise(() => {}))
    act(() => result.current.reintentar())
    expect(result.current.lectura.estado).toBe('cargando')
  })
})

describe('useTarjetasDeGrupo · nombre del anotador que no juega', () => {
  const conPadre: TarjetaDeGrupo = { ...t1, adminMode: true, anotador: { userId: 'u-padre', nombre: null } }

  it('lo lee de la ruta de anotadores (el navegador no lee profiles) y lo pinta en la tarjeta', async () => {
    fetchTarjetas.mockResolvedValue([conPadre])
    leerNombres.mockResolvedValue(new Map([['u-padre', 'Rodrigo Ossandón']]))
    const { result } = renderHook(() => useTarjetasDeGrupo('t1', 'copa'))
    await waitFor(() => {
      const l = result.current.lectura
      expect(l.estado === 'listo' && l.tarjetas[0].anotador).toEqual({ userId: 'u-padre', nombre: 'Rodrigo Ossandón' })
    })
    expect(leerNombres).toHaveBeenCalledWith('copa')
  })

  it('si la ruta falla queda sin nombre («Anota otra persona»); sin slug no se lee', async () => {
    fetchTarjetas.mockResolvedValue([conPadre])
    leerNombres.mockRejectedValue(new Error('500'))
    const { result } = renderHook(() => useTarjetasDeGrupo('t1', 'copa'))
    await waitFor(() => expect(leerNombres).toHaveBeenCalled())
    const l = result.current.lectura
    expect(l.estado === 'listo' && l.tarjetas[0].anotador).toEqual({ userId: 'u-padre', nombre: null })
    leerNombres.mockClear()
    renderHook(() => useTarjetasDeGrupo('t1'))
    await waitFor(() => expect(fetchTarjetas).toHaveBeenCalledTimes(2))
    expect(leerNombres).not.toHaveBeenCalled()
  })

  it('si la ruta falla, la próxima relectura vuelve a pedir el nombre hasta que llega (señal de cancha)', async () => {
    fetchTarjetas.mockResolvedValue([conPadre])
    leerNombres.mockRejectedValueOnce(new Error('sin señal')).mockResolvedValue(new Map([['u-padre', 'Rodrigo Ossandón']]))
    const { result } = renderHook(() => useTarjetasDeGrupo('t1', 'copa'))
    await waitFor(() => expect(leerNombres).toHaveBeenCalledTimes(1))
    await act(async () => { result.current.refrescar() })
    await waitFor(() => {
      const l = result.current.lectura
      expect(l.estado === 'listo' && l.tarjetas[0].anotador).toEqual({ userId: 'u-padre', nombre: 'Rodrigo Ossandón' })
    })
    expect(leerNombres).toHaveBeenCalledTimes(2)
  })

  it('aplicarAnotador con el nombre del buscador lo pinta al tiro, sin leer la ruta', async () => {
    fetchTarjetas.mockResolvedValue([t1])
    const { result } = renderHook(() => useTarjetasDeGrupo('t1', 'copa'))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    act(() => result.current.aplicarAnotador('g1', 'u-padre', 'Rodrigo Ossandón'))
    const l = result.current.lectura
    expect(l.estado === 'listo' && l.tarjetas[0].anotador).toEqual({ userId: 'u-padre', nombre: 'Rodrigo Ossandón' })
    expect(leerNombres).not.toHaveBeenCalled()
  })
})
