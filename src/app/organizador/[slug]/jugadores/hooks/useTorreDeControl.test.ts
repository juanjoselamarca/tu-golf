// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({ rpc: vi.fn() }) }))

const tarjetas = [{
  grupoId: 'g1', nombre: 'Match 1', teeTime: '2026-12-10T11:00:00.000Z', rondaId: 'r1', codigo: 'C1', cerrada: false,
  jugadores: ['Ana Pérez', 'Bea Ross'], esDemo: false, cuentas: [], cuentasDeLaSalida: [], formatoJuego: 'match_play',
  adminMode: true, anotador: null,
}]
let lecturaGrupos: { estado: 'cargando' } | { estado: 'error' } | { estado: 'listo'; porGrupos: boolean; tarjetas: typeof tarjetas; userId: string | null }
const refrescar = vi.fn()
const reintentarGrupos = vi.fn()
vi.mock('../../scoring/hooks/useTarjetasDeGrupo', () => ({
  useTarjetasDeGrupo: () => ({ lectura: lecturaGrupos, reintentar: reintentarGrupos, refrescar, aplicarAnotador: vi.fn() }),
}))
vi.mock('../../scoring/hooks/useCambiarAnotador', () => ({ useCambiarAnotador: () => ({ tarjeta: null }) }))
const recargarTardios = vi.fn(async () => {})
vi.mock('./useGolpesTardios', () => ({
  useGolpesTardios: () => ({ envios: [], cargando: false, error: null, resolviendo: null, recargar: recargarTardios, resolver: vi.fn() }),
}))

const pedirActividad = vi.fn()
vi.mock('@/lib/data/tournaments/actividad-de-salidas', () => ({ pedirActividadDeSalidas: (s: string) => pedirActividad(s) }))
const loadLive = vi.fn()
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({ loadTorneoEnVivo: (s: string) => loadLive(s) }))

import { useTorreDeControl } from './useTorreDeControl'

const ACTIVIDAD = { ahora: '2026-12-10T12:00:00.000Z', tarjetas: [{ grupoId: 'g1', hoyosJugados: 4, totalHoyos: 9, ultimaAnotacion: '2026-12-10T11:58:00.000Z', equipoIds: [] }] }

beforeEach(() => {
  lecturaGrupos = { estado: 'listo', porGrupos: true, tarjetas, userId: 'org' }
  pedirActividad.mockReset().mockResolvedValue({ estado: 'ok', actividad: ACTIVIDAD })
  loadLive.mockReset().mockResolvedValue({ status: 'transient' })
  refrescar.mockReset()
  reintentarGrupos.mockReset()
})

describe('useTorreDeControl', () => {
  it('inactivo no pide nada', async () => {
    renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: false }))
    await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    expect(pedirActividad).not.toHaveBeenCalled()
  })

  it('cargando → listo con las salidas, aunque /live falle (la bajada cae a los jugadores)', async () => {
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    expect(result.current.lectura.estado).toBe('cargando')
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    const l = result.current.lectura
    if (l.estado !== 'listo') throw new Error('no listo')
    expect(l.salidas).toHaveLength(1)
    expect(l.salidas[0].estado).toEqual({ tipo: 'en_curso', tras: 4 })
    expect(l.salidas[0].bajada).toEqual(['Ana Pérez, Bea Ross'])
    expect(pedirActividad).toHaveBeenCalledWith('lb')
  })

  it('la primera lectura de la actividad falla: error; «Reintentar» vuelve a pedir y queda listo', async () => {
    pedirActividad.mockResolvedValueOnce({ estado: 'error' })
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('error'))
    act(() => result.current.reintentar())
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    expect(pedirActividad).toHaveBeenCalledTimes(2)
  })

  it('un fallo después de una lectura buena conserva la lista; la segunda vuelta refresca tarjetas y tardíos', async () => {
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    pedirActividad.mockResolvedValueOnce({ estado: 'error' })
    await act(async () => { result.current.reintentar() })
    await waitFor(() => expect(pedirActividad).toHaveBeenCalledTimes(2))
    expect(result.current.lectura.estado).toBe('listo')
    expect(refrescar).toHaveBeenCalled()
    expect(recargarTardios).toHaveBeenCalled()
  })

  it('las tarjetas no cargan: error, y «Reintentar» las relee', async () => {
    lecturaGrupos = { estado: 'error' }
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('error'))
    act(() => result.current.reintentar())
    expect(reintentarGrupos).toHaveBeenCalled()
  })
})
