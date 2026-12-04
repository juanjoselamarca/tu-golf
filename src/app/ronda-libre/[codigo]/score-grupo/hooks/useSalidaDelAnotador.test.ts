import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const resolver = vi.hoisted(() => ({ siguiente: [] as unknown[], formato: 'match_play', torneo: { slug: 'lb' } as unknown }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/auth/sesion-del-scorer', () => ({ sesionDelScorer: vi.fn(async () => resolver.siguiente.shift()) }))
vi.mock('@/lib/data/tournaments/tarjetas-que-anoto', () => ({
  fetchRondaDelCodigo: vi.fn(async () => ({ id: 'r1', formato: resolver.formato })),
  fetchTorneoDeLaTarjeta: vi.fn(async () => resolver.torneo),
  fetchTarjetasDeMiSalida: vi.fn(async () => resolver.siguiente.shift()),
}))
vi.mock('@/lib/torneo/match-en-la-copa', () => ({ destinoDeLaTarjetaEnLaCopa: () => '/torneo/lb/en-vivo?match=x' }))

import { aplicarResolucion, resolverSalidaDelAnotador, unirTarjetas, useSalidaDelAnotador, type SalidaDelScorer } from './useSalidaDelAnotador'

const M3 = { codigo: 'M3', grupo: 'Match 3' }
const M4 = { codigo: 'M4', grupo: 'Match 4' }
const COPA = (tarjetas = [M3, M4]): SalidaDelScorer => ({ modo: 'salida', tipo: 'copa', slug: 'lb', tarjetas })
const SRV = (tarjetas = [M3, M4]) => ({ modo: 'salida' as const, salida: { userId: 'u1', slug: 'lb', tipo: 'copa' as const, tarjetas } })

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
    expect(r.salida.modo === 'salida' && r.salida.tarjetas.map(t => t.codigo)).toEqual(['M3', 'M4'])
  })
  it('en la copa, un «clasico» posterior no saca al anotador de la copa', () => {
    const prev = COPA()
    expect(aplicarResolucion(prev, { modo: 'clasico' }, false, null).salida).toBe(prev)
  })
  it('al abrir manda el servidor sobre la copia (la copia nombraba una tarjeta que ya no es de este teléfono)', () => {
    const r = aplicarResolucion(COPA(), SRV([M3]), true, null)
    expect(r.salida.modo === 'salida' && r.salida.tarjetas.map(t => t.codigo)).toEqual(['M3'])
  })
  it('sin servidor, la copia de OTRO usuario de este teléfono no se usa', () => {
    const copia = { v: 1 as const, userId: 'otro', slug: 'lb', tipo: 'copa' as const, tarjetas: [M3, M4] }
    expect(aplicarResolucion(COPA(), { modo: 'sin_servidor', userId: 'u1' }, true, copia).salida).toEqual({ modo: 'clasico' })
    const propia = { ...copia, userId: 'u1' }
    const prev = COPA()
    expect(aplicarResolucion(prev, { modo: 'sin_servidor', userId: 'u1' }, true, propia).salida).toBe(prev)
  })
})

describe('useSalidaDelAnotador — vuelve a preguntar', () => {
  beforeEach(() => { localStorage.clear(); resolver.siguiente = []; resolver.formato = 'match_play'; resolver.torneo = { slug: 'lb' } })
  afterEach(() => vi.clearAllMocks())

  it('sin señal al abrir: clásico; al volver la señal (online): la copa con las dos tarjetas', async () => {
    resolver.siguiente = [{ estado: 'sin_conexion' }]
    const { result } = renderHook(() => useSalidaDelAnotador('M3', false))
    await waitFor(() => expect(result.current).toEqual({ modo: 'clasico' }))
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [M3, M4]]
    await act(async () => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(result.current).toEqual(COPA()))
  })

  it('la señal vuelve con la primera pregunta en vuelo: al terminar «sin servidor» pregunta de nuevo y pasa a la copa', async () => {
    let soltar!: (v: unknown) => void
    resolver.siguiente = [new Promise((r) => { soltar = r })]
    const { result } = renderHook(() => useSalidaDelAnotador('M3', false))
    await act(async () => { window.dispatchEvent(new Event('online')) })
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [M3, M4]]
    await act(async () => { soltar({ estado: 'sin_conexion' }) })
    await waitFor(() => expect(result.current).toEqual(COPA()))
  })

  it('en la copa con una tarjeta: al volver la pestaña entra la que le traspasaron', async () => {
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [M3]]
    const { result } = renderHook(() => useSalidaDelAnotador('M3', false))
    await waitFor(() => expect(result.current).toEqual(COPA([M3])))
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [M3, M4]]
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(result.current).toEqual(COPA([M3, M4])))
  })
})

describe('resolverSalidaDelAnotador — parejas del scramble (Padre-Hijo)', () => {
  const P1 = { codigo: 'P1', grupo: 'Pareja P1' }
  const P2 = { codigo: 'P2', grupo: 'Pareja P2' }
  beforeEach(() => { resolver.formato = 'scramble'; resolver.torneo = { slug: 'ph' } })
  afterEach(() => { resolver.formato = 'match_play'; resolver.torneo = { slug: 'lb' }; vi.clearAllMocks() })

  it('dos parejas de la salida con el mismo anotador: la pantalla de la salida, tipo parejas', async () => {
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [P1, P2]]
    expect(await resolverSalidaDelAnotador({} as never, 'P1')).toEqual({
      modo: 'salida', salida: { userId: 'u1', slug: 'ph', tipo: 'parejas', tarjetas: [P1, P2] },
    })
  })
  it('una pareja sola en su salida: el scorer de siempre (sin hueco)', async () => {
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [P1]]
    expect(await resolverSalidaDelAnotador({} as never, 'P1')).toEqual({ modo: 'clasico' })
  })
  it('scramble de una ronda libre suelta (sin torneo): el scorer de siempre', async () => {
    resolver.torneo = null
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }, [P1, P2]]
    expect(await resolverSalidaDelAnotador({} as never, 'P1')).toEqual({ modo: 'clasico' })
  })
  it('stroke play individual: ni siquiera lee el torneo', async () => {
    resolver.formato = 'stroke_play'
    resolver.siguiente = [{ estado: 'ok', userId: 'u1', email: null }]
    const { fetchTorneoDeLaTarjeta } = await import('@/lib/data/tournaments/tarjetas-que-anoto')
    expect(await resolverSalidaDelAnotador({} as never, 'P1')).toEqual({ modo: 'clasico' })
    expect(fetchTorneoDeLaTarjeta).not.toHaveBeenCalled()
  })
  it('en la salida de parejas, una pareja traspasada a otro teléfono no la saca de la pantalla', () => {
    const prev: SalidaDelScorer = { modo: 'salida', tipo: 'parejas', slug: 'ph', tarjetas: [P1, P2] }
    expect(aplicarResolucion(prev, { modo: 'clasico' }, false, null).salida).toBe(prev)
  })
  it('sin servidor, la copia de parejas abre la salida de parejas', () => {
    const copia = { v: 1 as const, userId: 'u1', slug: 'ph', tipo: 'parejas' as const, tarjetas: [P1, P2] }
    expect(aplicarResolucion({ modo: 'resolviendo' }, { modo: 'sin_servidor' }, true, copia).salida)
      .toEqual({ modo: 'salida', tipo: 'parejas', slug: 'ph', tarjetas: [P1, P2] })
  })
})
