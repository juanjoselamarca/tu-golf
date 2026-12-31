// Hándicaps del scorer individual: con sesión, lo local; sin sesión y con índices de perfil, lo de `/live`; si `/live`
// no sale, bruto con aviso de error y se relee hasta tenerlo.
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RondaLibre } from '@/types/ronda'
import { ESPERA_PUBLICOS_AL_ABRIR_MS, useHandicapsDelScorer } from './useHandicapsDelScorer'

const m = vi.hoisted(() => ({
  local: vi.fn(),
  publicos: vi.fn(),
  releerRonda: vi.fn(),
  /** Las `leer` de cada relectura armada, para dispararlas a mano. */
  relecturas: [] as Array<() => Promise<boolean>>,
}))
vi.mock('@/lib/data/ronda-libre-scorer', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/ronda-libre-scorer')>()),
  resolverHandicapsDelScorer: m.local,
  handicapsPublicosDelScorer: m.publicos,
  fetchRondaLibreParaScorer: m.releerRonda,
}))
vi.mock('@/lib/red/relectura-con-espera', () => ({
  crearRelecturaConEspera: ({ leer }: { leer: () => Promise<boolean> }) => {
    m.relecturas.push(leer)
    return { iniciar: () => {}, rearmar: () => {}, cancelar: () => {} }
  },
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))

const supabase = {} as SupabaseClient
const conPerfil = { id: 'p1', user_id: 'u1', handicap: null, handicap_de_inscripcion: false }
const ronda = (modo_juego = 'neto') =>
  ({ id: 'r1', codigo: 'ABC123', modo_juego, formato_juego: 'stroke_play', ronda_libre_jugadores: [conPerfil] }) as unknown as RondaLibre

/** Lo que lee este teléfono: sin sesión, el índice del perfil no se lee y queda en 0. */
const local = (hcp: number, extra: Record<string, unknown> = {}) =>
  ({ hcpMap: { p1: hcp }, displayMap: {}, sinIndice: new Set(), hcpAMostrar: () => null, escalaDelHcpLeida: true, escalaReintentable: false, ...extra })
const publicos = { hcpMap: { p1: 9 }, hcpAMostrar: () => 10 }

beforeEach(() => {
  m.local.mockReset()
  m.publicos.mockReset()
  m.releerRonda.mockReset()
  m.relecturas = []
})

describe('useHandicapsDelScorer', () => {
  it('con sesión: lo de este teléfono; no pide `/live`', async () => {
    m.local.mockResolvedValue(local(9))
    const { result } = renderHook(() => useHandicapsDelScorer())
    await act(() => result.current.cargar(supabase, ronda(), 72, true))
    expect(result.current.playerHcp).toEqual({ p1: 9 })
    expect(result.current.netoNoDisponible).toBe(false)
    expect(m.publicos).not.toHaveBeenCalled()
  })

  it('sin sesión con índice de perfil: puntúa con lo de `/live` y no queda en bruto (el espectador ve todo)', async () => {
    // Aunque la escala local no se haya leído: con lo de `/live` no hay nada que releer.
    m.local.mockResolvedValue(local(0, { escalaDelHcpLeida: false, escalaReintentable: true }))
    m.publicos.mockResolvedValue(publicos)
    const { result } = renderHook(() => useHandicapsDelScorer())
    await act(() => result.current.cargar(supabase, ronda(), 72, false))
    expect(result.current.playerHcp).toEqual({ p1: 9 })
    expect(result.current.hcpAMostrar('p1')).toBe(10)
    expect(result.current.netoNoDisponible).toBe(false)
    expect(m.relecturas).toHaveLength(0)
  })

  it('sin sesión y `/live` sin salir: bruto con aviso, y la relectura lo arregla cuando vuelve la señal', async () => {
    m.local.mockResolvedValue(local(0))
    m.publicos.mockResolvedValueOnce(null)
    const { result } = renderHook(() => useHandicapsDelScorer())
    await act(() => result.current.cargar(supabase, ronda(), 72, false))
    expect(result.current.netoNoDisponible).toBe(true)
    expect(m.relecturas).toHaveLength(1)
    // Sigue sin señal: pide otra vuelta.
    m.publicos.mockResolvedValueOnce(null)
    let otraVez = false
    await act(async () => { otraVez = await m.relecturas[0]() })
    expect(otraVez).toBe(true)
    expect(result.current.netoNoDisponible).toBe(true)
    // Volvió: neto completo, sin más vueltas.
    m.publicos.mockResolvedValueOnce(publicos)
    await act(async () => { otraVez = await m.relecturas[0]() })
    expect(otraVez).toBe(false)
    expect(result.current.netoNoDisponible).toBe(false)
    expect(result.current.playerHcp).toEqual({ p1: 9 })
  })

  // Fable PR2 v2 P2 / v3: comparar siempre contra la ronda de la apertura dejaba el scorer en bruto para siempre si el
  // creador corregía algo después de abrirlo.
  const noCoincide = { noCoincide: true, respuesta: { status: 'ok', marca: 'la-respuesta-de-live' } }
  const abrirSinPublicos = async (opciones?: Parameters<typeof useHandicapsDelScorer>[0]) => {
    m.local.mockResolvedValue(local(0))
    m.publicos.mockResolvedValueOnce(null)
    const hook = renderHook(() => useHandicapsDelScorer(opciones))
    await act(() => hook.result.current.cargar(supabase, ronda(), 72, false))
    expect(hook.result.current.netoNoDisponible).toBe(true)
    return hook
  }
  const vuelta = async () => { let otra = false; await act(async () => { otra = await m.relecturas[0]() }); return otra }

  it('la ronda cambió después de abrir: se relee y la MISMA respuesta de `/live` se compara con la versión nueva', async () => {
    const { result } = await abrirSinPublicos()
    const nueva = { ...ronda(), hcp_pct: 90 } as unknown as RondaLibre
    m.publicos.mockImplementation(async (r: RondaLibre) => (r === nueva ? publicos : noCoincide))
    // Sin señal para releer la ronda: otra vuelta.
    m.releerRonda.mockResolvedValueOnce({ estado: 'sin_conexion' })
    expect(await vuelta()).toBe(true)
    expect(result.current.netoNoDisponible).toBe(true)
    m.releerRonda.mockResolvedValueOnce({ estado: 'ok', ronda: nueva })
    m.publicos.mockClear()
    expect(await vuelta()).toBe(false)
    expect(result.current.netoNoDisponible).toBe(false)
    expect(result.current.playerHcp).toEqual({ p1: 9 })
    // La segunda comparación usa la respuesta ya recibida, sin otro viaje a `/live` (v3 P2-2).
    const [, cargar] = m.publicos.mock.calls[1]
    expect(await cargar('ABC123')).toBe(noCoincide.respuesta)
  })
  it('releída la ronda, la vuelta siguiente compara con esa versión sin volver a leerla', async () => {
    const { result } = await abrirSinPublicos()
    const nueva = { ...ronda(), hcp_pct: 90 } as unknown as RondaLibre
    // `/live` sigue viejo respecto de la nueva en esta vuelta…
    m.publicos.mockResolvedValue(noCoincide)
    m.releerRonda.mockResolvedValueOnce({ estado: 'ok', ronda: nueva })
    expect(await vuelta()).toBe(true)
    // …y en la siguiente ya coincide con la nueva: se pide contra ella y no se relee la ronda.
    m.publicos.mockImplementation(async (r: RondaLibre) => (r === nueva ? publicos : noCoincide))
    expect(await vuelta()).toBe(false)
    expect(m.publicos.mock.calls.at(-1)?.[0]).toBe(nueva)
    expect(m.releerRonda).toHaveBeenCalledTimes(1)
    expect(result.current.playerHcp).toEqual({ p1: 9 })
  })
  it('la ronda cambió en algo que arma la tarjeta (hoyos): no toma hándicaps, pide recargar la tarjeta entera', async () => {
    const alCambiarLaTarjeta = vi.fn()
    const { result } = await abrirSinPublicos({ alCambiarLaTarjeta })
    m.publicos.mockImplementation(async (r: RondaLibre) => (r.holes === 9 ? publicos : noCoincide))
    m.releerRonda.mockResolvedValueOnce({ estado: 'ok', ronda: { ...ronda(), holes: 9 } })
    expect(await vuelta()).toBe(false)
    expect(alCambiarLaTarjeta).toHaveBeenCalledTimes(1)
    expect(result.current.netoNoDisponible).toBe(true)
    expect(result.current.playerHcp).toEqual({ p1: 0 })
  })
  it('`/live` de otra versión al abrir: bruto con aviso y relectura armada', async () => {
    m.local.mockResolvedValue(local(0))
    m.publicos.mockResolvedValueOnce(noCoincide)
    const { result } = renderHook(() => useHandicapsDelScorer())
    await act(() => result.current.cargar(supabase, ronda(), 72, false))
    expect(result.current.netoNoDisponible).toBe(true)
    expect(result.current.playerHcp).toEqual({ p1: 0 })
    expect(m.relecturas).toHaveLength(1)
  })
  it('gross sin sesión: no hace falta ningún índice', async () => {
    m.local.mockResolvedValue(local(0))
    const { result } = renderHook(() => useHandicapsDelScorer())
    await act(() => result.current.cargar(supabase, ronda('gross'), 72, false))
    expect(result.current.netoNoDisponible).toBe(false)
    expect(m.publicos).not.toHaveBeenCalled()
  })

  it('cancelada en plena carga (desmontaje o recarga): no aplica nada ni arma relecturas', async () => {
    let soltar: (v: unknown) => void = () => {}
    m.local.mockReturnValue(new Promise(res => { soltar = res }))
    m.publicos.mockResolvedValue(null)
    const { result } = renderHook(() => useHandicapsDelScorer())
    let carga: Promise<void> = Promise.resolve()
    act(() => { carga = result.current.cargar(supabase, ronda(), 72, false) })
    act(() => result.current.cancelar())
    await act(async () => { soltar(local(0, { escalaDelHcpLeida: false, escalaReintentable: true })); await carga })
    expect(result.current.netoNoDisponible).toBe(false)
    expect(result.current.playerHcp).toEqual({})
    expect(m.relecturas).toHaveLength(0)
  })

  it('cancelada con una relectura de `/live` en vuelo: lo que llega después no se aplica', async () => {
    m.local.mockResolvedValue(local(0))
    m.publicos.mockResolvedValueOnce(null)
    const { result } = renderHook(() => useHandicapsDelScorer())
    await act(() => result.current.cargar(supabase, ronda(), 72, false))
    let soltar: (v: unknown) => void = () => {}
    m.publicos.mockReturnValueOnce(new Promise(res => { soltar = res }))
    let lectura: Promise<boolean> = Promise.resolve(true)
    act(() => { lectura = m.relecturas[0]() })
    act(() => result.current.cancelar())
    await act(async () => { soltar(publicos); await lectura })
    expect(result.current.netoNoDisponible).toBe(true)
    expect(result.current.playerHcp).toEqual({ p1: 0 })
  })

  it('`/live` lento al abrir: pasada la espera abre en bruto, y el neto entra cuando llega (sin relecturas)', async () => {
    vi.useFakeTimers()
    try {
      m.local.mockResolvedValue(local(0))
      let soltar: (v: unknown) => void = () => {}
      m.publicos.mockReturnValue(new Promise(res => { soltar = res }))
      const { result } = renderHook(() => useHandicapsDelScorer())
      let carga: Promise<void> = Promise.resolve()
      act(() => { carga = result.current.cargar(supabase, ronda(), 72, false) })
      await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_PUBLICOS_AL_ABRIR_MS); await carga })
      expect(result.current.netoNoDisponible).toBe(true)
      expect(result.current.playerHcp).toEqual({ p1: 0 })
      await act(async () => { soltar(publicos); await vi.advanceTimersByTimeAsync(0) })
      expect(result.current.netoNoDisponible).toBe(false)
      expect(result.current.playerHcp).toEqual({ p1: 9 })
      expect(m.relecturas).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('`/live` lento y la carga anulada antes de que llegue: no se aplica ni arma relecturas', async () => {
    vi.useFakeTimers()
    try {
      m.local.mockResolvedValue(local(0))
      let soltar: (v: unknown) => void = () => {}
      m.publicos.mockReturnValue(new Promise(res => { soltar = res }))
      const { result } = renderHook(() => useHandicapsDelScorer())
      let carga: Promise<void> = Promise.resolve()
      act(() => { carga = result.current.cargar(supabase, ronda(), 72, false) })
      await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_PUBLICOS_AL_ABRIR_MS); await carga })
      act(() => result.current.cancelar())
      await act(async () => { soltar(null); await vi.advanceTimersByTimeAsync(0) })
      expect(m.relecturas).toHaveLength(0)
      expect(result.current.playerHcp).toEqual({ p1: 0 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('la relectura de la escala del HCP visible no pisa el HCP que llegó de `/live`', async () => {
    m.local.mockResolvedValueOnce(local(0, { escalaDelHcpLeida: false, escalaReintentable: true }))
    m.publicos.mockResolvedValueOnce(null)
    const { result } = renderHook(() => useHandicapsDelScorer())
    await act(() => result.current.cargar(supabase, ronda(), 72, false))
    expect(m.relecturas).toHaveLength(2) // `/live` y la escala
    m.publicos.mockResolvedValueOnce(publicos)
    await act(async () => { await m.relecturas[0]() })
    m.local.mockResolvedValueOnce(local(0, { hcpAMostrar: () => 99 }))
    let otraVez = true
    await act(async () => { otraVez = await m.relecturas[1]() })
    expect(otraVez).toBe(false)
    expect(result.current.hcpAMostrar('p1')).toBe(10)
  })
})
