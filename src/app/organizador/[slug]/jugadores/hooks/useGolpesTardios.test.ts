// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/round-notifications', () => ({ triggerRoundUpdatePush: vi.fn() }))

import { useGolpesTardios, INTERVALO_SONDEO_TARDIOS_MS } from './useGolpesTardios'

const FILA = {
  id: 'gt1', grupo_id: 'g2', grupo_nombre: 'Salida 2', ronda_id: 'r1', codigo: 'TARD01', ronda_estado: 'en_curso',
  jugador_id: 'j1', equipo_id: null, nombre: 'Ross', hoyo: 5, golpes: 4, golpes_actuales: 5,
  de_user_id: 'u-diego', de_nombre: 'Diego', llego_at: '2026-12-10T14:00:00Z',
}
const CON_TARDIOS = { data: { filas: [FILA], tarjetas: [] }, error: null }
const SIN_TARDIOS = { data: { filas: [], tarjetas: [] }, error: null }

function diferido<T>() {
  let resolver!: (v: T) => void
  const promesa = new Promise<T>(r => { resolver = r })
  return { promesa, resolver }
}

const rpc = vi.fn()
const supabase = { rpc } as never

beforeEach(() => rpc.mockReset())

describe('useGolpesTardios', () => {
  it('inactivo no lee', async () => {
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: false }))
    await act(async () => {})
    expect(rpc).not.toHaveBeenCalled()
    expect(result.current.envios).toEqual([])
  })

  it('activo lee los envíos del torneo', async () => {
    rpc.mockResolvedValue(CON_TARDIOS)
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.envios.map(e => e.clave)).toEqual(['r1:u-diego']))
    expect(rpc).toHaveBeenCalledWith('golpes_tardios_del_torneo', { p_tournament_id: 't1' })
    expect(result.current.error).toBeNull()
  })

  it('un error de lectura deja el copy y conserva lo anterior', async () => {
    rpc.mockResolvedValueOnce(CON_TARDIOS).mockResolvedValueOnce({ data: null, error: { code: '57014' } })
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.envios).toHaveLength(1))
    await act(async () => { await result.current.recargar() })
    expect(result.current.error).toBe('Sin señal. Prueba de nuevo.')
    expect(result.current.envios).toHaveLength(1)
  })

  it('usar: llama a resolver, saca el envío y relee', async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve(
      fn === 'resolver_golpes_tardios' ? { data: { estado: 'usado', filas: 1, omitidos: [], cambiados: [] }, error: null }
        : rpc.mock.calls.filter(c => c[0] === 'golpes_tardios_del_torneo').length > 1 ? SIN_TARDIOS : CON_TARDIOS,
    ))
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.envios).toHaveLength(1))
    let r: unknown
    await act(async () => { r = await result.current.resolver(result.current.envios[0], true) })
    expect(r).toEqual({ estado: 'ok', accion: 'usado', omitidos: [], cambiados: [], aviso: null })
    expect(rpc).toHaveBeenCalledWith('resolver_golpes_tardios', { p_ronda_id: 'r1', p_de_user_id: 'u-diego', p_vistos: [{ id: 'gt1', actual: 5 }], p_usar: true })
    expect(result.current.envios).toEqual([])
    expect(result.current.resolviendo).toBeNull()
  })

  it('un segundo toque mientras se guarda no sale', async () => {
    const d = diferido<unknown>()
    rpc.mockImplementation((fn: string) => (fn === 'resolver_golpes_tardios' ? d.promesa : Promise.resolve(CON_TARDIOS)))
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.envios).toHaveLength(1))
    const envio = result.current.envios[0]
    let primero!: Promise<unknown>
    act(() => { primero = result.current.resolver(envio, false) })
    await waitFor(() => expect(result.current.resolviendo).toBe('r1:u-diego'))
    let segundo: unknown
    await act(async () => { segundo = await result.current.resolver(envio, true) })
    expect(segundo).toMatchObject({ estado: 'error' })
    expect(rpc.mock.calls.filter(c => c[0] === 'resolver_golpes_tardios')).toHaveLength(1)
    await act(async () => { d.resolver({ data: { estado: 'descartado', filas: 1 }, error: null }); await primero })
    expect(result.current.resolviendo).toBeNull()
  })

  it('hoyos dados omitidos: el envío sigue en la lista (releído) con su clave', async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve(
      fn === 'resolver_golpes_tardios' ? { data: { estado: 'usado', filas: 0, omitidos: [5] }, error: null } : CON_TARDIOS,
    ))
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.envios).toHaveLength(1))
    let r: unknown
    await act(async () => { r = await result.current.resolver(result.current.envios[0], true) })
    expect(r).toMatchObject({ estado: 'ok', omitidos: [5] })
    expect(result.current.envios.map(e => e.clave)).toEqual(['r1:u-diego'])
  })

  it('hoyo cambiado con la hoja abierta: el envío sigue en la lista (releído) y vuelve el aviso', async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve(
      fn === 'resolver_golpes_tardios' ? { data: { estado: 'usado', filas: 0, omitidos: [], cambiados: [5] }, error: null } : CON_TARDIOS,
    ))
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.envios).toHaveLength(1))
    let r: unknown
    await act(async () => { r = await result.current.resolver(result.current.envios[0], true) })
    expect(r).toMatchObject({ estado: 'ok', cambiados: [5], aviso: 'El hoyo 5 cambió en la tarjeta: revísalo.' })
    expect(rpc.mock.calls.filter(c => c[0] === 'golpes_tardios_del_torneo')).toHaveLength(2)
    expect(result.current.envios.map(e => e.clave)).toEqual(['r1:u-diego'])
  })

  it('hoja abierta: relee al abrir y con sondeo mientras sigue abierta; cerrada, deja de sondear', async () => {
    vi.useFakeTimers()
    try {
      rpc.mockResolvedValue(CON_TARDIOS)
      const lecturas = () => rpc.mock.calls.filter(c => c[0] === 'golpes_tardios_del_torneo').length
      const { rerender } = renderHook(({ abierta }) => useGolpesTardios({ supabase, tournamentId: 't1', activo: true, hojaAbierta: abierta }),
        { initialProps: { abierta: false } })
      await act(async () => {})
      expect(lecturas()).toBe(1)
      rerender({ abierta: true })
      await act(async () => {})
      expect(lecturas()).toBe(2)
      await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_TARDIOS_MS) })
      expect(lecturas()).toBe(3)
      await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_TARDIOS_MS) })
      expect(lecturas()).toBe(4)
      rerender({ abierta: false })
      await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_TARDIOS_MS * 3) })
      expect(lecturas()).toBe(4)
    } finally {
      vi.useRealTimers()
    }
  })

  it('hoja abierta: el sondeo no lee mientras se resuelve', async () => {
    vi.useFakeTimers()
    try {
      const d = diferido<unknown>()
      rpc.mockImplementation((fn: string) => (fn === 'resolver_golpes_tardios' ? d.promesa : Promise.resolve(CON_TARDIOS)))
      const lecturas = () => rpc.mock.calls.filter(c => c[0] === 'golpes_tardios_del_torneo').length
      const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true, hojaAbierta: true }))
      await act(async () => {})
      expect(result.current.envios).toHaveLength(1)
      const antes = lecturas()
      let resolviendo!: Promise<unknown>
      act(() => { resolviendo = result.current.resolver(result.current.envios[0], true) })
      // Un tick del sondeo (menos que el plazo de 12 s del resolver, que con relojes falsos también corre).
      await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_TARDIOS_MS) })
      expect(lecturas()).toBe(antes)
      await act(async () => { d.resolver({ data: { estado: 'usado', filas: 1, omitidos: [], cambiados: [] }, error: null }); await resolviendo })
      expect(lecturas()).toBe(antes + 1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('equipo terminado: devuelve el copy y relee (la tarjeta cambió)', async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve(
      fn === 'resolver_golpes_tardios'
        ? { data: null, error: { code: 'P0003', details: 'equipo_terminado' } }
        : CON_TARDIOS,
    ))
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.envios).toHaveLength(1))
    let r: unknown
    await act(async () => { r = await result.current.resolver(result.current.envios[0], true) })
    expect(r).toMatchObject({ estado: 'error', motivo: 'equipo_terminado' })
    expect(rpc.mock.calls.filter(c => c[0] === 'golpes_tardios_del_torneo')).toHaveLength(2)
    expect(result.current.envios).toHaveLength(1)
  })

  it('sin señal al resolver: no relee', async () => {
    rpc.mockImplementation((fn: string) => (fn === 'resolver_golpes_tardios' ? Promise.reject(new Error('fetch failed')) : Promise.resolve(CON_TARDIOS)))
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.envios).toHaveLength(1))
    await act(async () => { await result.current.resolver(result.current.envios[0], true) })
    expect(rpc.mock.calls.filter(c => c[0] === 'golpes_tardios_del_torneo')).toHaveLength(1)
  })

  it('una lectura vieja que vuelve tarde no pisa a la nueva', async () => {
    const vieja = diferido<unknown>()
    rpc.mockReturnValueOnce(vieja.promesa).mockResolvedValueOnce(SIN_TARDIOS)
    const { result } = renderHook(() => useGolpesTardios({ supabase, tournamentId: 't1', activo: true }))
    await act(async () => { await result.current.recargar() })
    await act(async () => { vieja.resolver(CON_TARDIOS) })
    expect(result.current.envios).toEqual([])
  })
})
