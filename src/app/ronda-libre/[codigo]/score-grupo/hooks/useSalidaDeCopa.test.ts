import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const resolver = vi.hoisted(() => ({ siguiente: [] as unknown[] }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/auth/sesion-del-scorer', () => ({ sesionDelScorer: vi.fn(async () => resolver.siguiente.shift()) }))
vi.mock('@/lib/data/tournaments/tarjetas-que-anoto', () => ({
  fetchRondaDelCodigo: vi.fn(async () => ({ id: 'r1', formato: 'match_play' })),
  fetchTorneoDeLaTarjeta: vi.fn(async () => ({ slug: 'lb' })),
  fetchTarjetasDeMiSalida: vi.fn(async () => resolver.siguiente.shift()),
}))
vi.mock('@/lib/torneo/match-en-la-copa', () => ({ destinoDeLaTarjetaEnLaCopa: () => '/torneo/lb/en-vivo?match=x' }))

import { aplicarResolucion, unirTarjetas, useSalidaDeCopa, type SalidaDelScorer } from './useSalidaDeCopa'

const M3 = { codigo: 'M3', grupo: 'Match 3' }
const M4 = { codigo: 'M4', grupo: 'Match 4' }
const COPA = (tarjetas = [M3, M4]): SalidaDelScorer => ({ modo: 'copa', slug: 'lb', tarjetas })
const SRV = (tarjetas = [M3, M4]) => ({ modo: 'copa' as const, salida: { userId: 'u1', slug: 'lb', tarjetas } })

describe('unirTarjetas', () => {
  it('sin tarjetas nuevas devuelve la MISMA lista (nada se remonta)', () => {
    const actuales = [M3]
    expect(unirTarjetas(actuales, [M3])).toBe(actuales)
    expect(unirTarjetas(actuales, [])).toBe(actuales)
  })
  it('la que le traspasaron a este teléfono entra en el orden de salida; ninguna sale', () => {
    expect(unirTarjetas([M4], [M3, M4]).map(t => t.codigo)).toEqual(['M3', 'M4'])
    expect(unirTarjetas([M3, M4], [M3, { codigo: 'M5', grupo: null }]).map(t => t.codigo)).toEqual(['M3', 'M5', 'M4'])
  })
})

describe('aplicarResolucion', () => {
  it('cayó al scorer de siempre sin servidor: al volver la señal pasa a la copa', () => {
    const cayo = aplicarResolucion({ modo: 'resolviendo' }, { modo: 'sin_servidor' }, true, null)
    expect(cayo).toEqual({ salida: { modo: 'clasico' }, reintentar: true })
    expect(aplicarResolucion(cayo.salida, SRV(), false, null).salida).toEqual(COPA())
  })
  it('clásico porque el servidor lo dijo: no se vuelve a preguntar', () => {
    expect(aplicarResolucion({ modo: 'resolviendo' }, { modo: 'clasico' }, true, null)).toEqual({ salida: { modo: 'clasico' }, reintentar: false })
  })
  it('en la copa, una respuesta sin tarjetas nuevas deja la salida tal cual (misma referencia)', () => {
    const prev = COPA()
    expect(aplicarResolucion(prev, SRV(), false, null).salida).toBe(prev)
  })
  it('en la copa, al volver la pestaña se suma la tarjeta traspasada', () => {
    const r = aplicarResolucion(COPA([M3]), SRV(), false, null)
    expect(r.salida.modo === 'copa' && r.salida.tarjetas.map(t => t.codigo)).toEqual(['M3', 'M4'])
  })
  it('en la copa, un «clasico» posterior no saca al anotador de la copa', () => {
    const prev = COPA()
    expect(aplicarResolucion(prev, { modo: 'clasico' }, false, null).salida).toBe(prev)
  })
  it('al abrir manda el servidor sobre la copia (la copia nombraba una tarjeta que ya no es de este teléfono)', () => {
    const r = aplicarResolucion(COPA(), SRV([M3]), true, null)
    expect(r.salida.modo === 'copa' && r.salida.tarjetas.map(t => t.codigo)).toEqual(['M3'])
  })
  it('sin servidor, la copia de OTRO usuario de este teléfono no se usa', () => {
    const copia = { v: 1 as const, userId: 'otro', slug: 'lb', tarjetas: [M3, M4] }
    expect(aplicarResolucion(COPA(), { modo: 'sin_servidor', userId: 'u1' }, true, copia).salida).toEqual({ modo: 'clasico' })
    const propia = { ...copia, userId: 'u1' }
    const prev = COPA()
    expect(aplicarResolucion(prev, { modo: 'sin_servidor', userId: 'u1' }, true, propia).salida).toBe(prev)
  })
})

describe('useSalidaDeCopa — vuelve a preguntar', () => {
  beforeEach(() => { localStorage.clear(); resolver.siguiente = [] })
  afterEach(() => vi.clearAllMocks())

  it('sin señal al abrir: clásico; al volver la señal (online): la copa con las dos tarjetas', async () => {
    resolver.siguiente = [{ estado: 'sin_conexion' }]
    const { result } = renderHook(() => useSalidaDeCopa('M3', false))
    await waitFor(() => expect(result.current).toEqual({ modo: 'clasico' }))
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [M3, M4]]
    await act(async () => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(result.current).toEqual(COPA()))
  })

  it('la señal vuelve con la primera pregunta en vuelo: al terminar «sin servidor» pregunta de nuevo y pasa a la copa', async () => {
    let soltar!: (v: unknown) => void
    resolver.siguiente = [new Promise((r) => { soltar = r })]
    const { result } = renderHook(() => useSalidaDeCopa('M3', false))
    await act(async () => { window.dispatchEvent(new Event('online')) })
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [M3, M4]]
    await act(async () => { soltar({ estado: 'sin_conexion' }) })
    await waitFor(() => expect(result.current).toEqual(COPA()))
  })

  it('en la copa con una tarjeta: al volver la pestaña entra la que le traspasaron', async () => {
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [M3]]
    const { result } = renderHook(() => useSalidaDeCopa('M3', false))
    await waitFor(() => expect(result.current).toEqual(COPA([M3])))
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [M3, M4]]
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(result.current).toEqual(COPA([M3, M4])))
  })
})
