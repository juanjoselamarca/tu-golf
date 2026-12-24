import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
/** Respuestas de `fetchTorneoDeLaTarjetaDelScorer` en orden; 'lanza' = la base falla. */
const respuestas = vi.hoisted(() => ({ cola: [] as unknown[], pedidos: 0 }))
vi.mock('@/lib/data/tournaments/tarjetas-que-anoto', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/tarjetas-que-anoto')>()),
  fetchTorneoDeLaTarjetaDelScorer: async () => {
    respuestas.pedidos++
    const r = respuestas.cola.length > 1 ? respuestas.cola.shift() : respuestas.cola[0]
    if (r === 'lanza') throw new Error('Failed to fetch')
    return r
  },
}))

const porGuardar = vi.hoisted(() => ({ valor: false as unknown }))
vi.mock('@/lib/data/ronda-libre-finalizar', () => ({
  tengoTarjetaPorGuardar: async () => {
    if (porGuardar.valor === 'lanza') throw new Error('Failed to fetch')
    return porGuardar.valor
  },
}))

import {
  PLAZO_ABRIR_LA_COPA_MS, destinoDeLaRondaCerrada, pantallaAlTerminar, useTerminarEnLaCopa,
} from '@/app/ronda-libre/[codigo]/score/hooks/useTerminarEnLaCopa'

const COPA = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
const MATCH = '/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC'

beforeEach(() => {
  replace.mockClear()
  respuestas.cola = []
  respuestas.pedidos = 0
})

describe('pantallaAlTerminar (LB-I)', () => {
  it('sin terminar: nada cambia, aunque sea copa', () => {
    expect(pantallaAlTerminar(false, { estado: 'listo', destino: MATCH })).toEqual({ tipo: 'resumen' })
  })
  it('terminada: copa → su match; leyendo → espera (con plazo); no es copa o no se sabe → «Ronda terminada»', () => {
    expect(pantallaAlTerminar(true, { estado: 'listo', destino: MATCH })).toEqual({ tipo: 'copa', a: MATCH })
    expect(pantallaAlTerminar(true, { estado: 'leyendo' })).toEqual({ tipo: 'esperar' })
    expect(pantallaAlTerminar(true, { estado: 'listo', destino: null })).toEqual({ tipo: 'resumen' })
    expect(pantallaAlTerminar(true, { estado: 'no_se_sabe' })).toEqual({ tipo: 'resumen' })
  })
})

describe('useTerminarEnLaCopa (LB-I)', () => {
  it('match de copa: mientras se anota no navega; al terminar va a su match (replace: atrás no vuelve al scorer)', async () => {
    respuestas.cola = [COPA]
    const { result, rerender } = renderHook((p: { terminada: boolean }) => useTerminarEnLaCopa({ rondaId: 'r1', codigo: 'ABC', terminada: p.terminada }), { initialProps: { terminada: false } })
    await waitFor(() => expect(result.current.destinoEnLaCopa).toBe(MATCH))
    expect(result.current.pantalla).toBe('resumen')
    expect(replace).not.toHaveBeenCalled()
    rerender({ terminada: true })
    expect(result.current.pantalla).toBe('copa')
    await waitFor(() => expect(replace).toHaveBeenCalledWith(MATCH))
    expect(respuestas.pedidos).toBe(1) // leído al cargar: no va a la red al cerrar
  })

  it('cruce de una llave: lo dice desde la carga (el cierre no rellena con par); una copa sin llave no', async () => {
    respuestas.cola = [{ ...COPA, esCruceDeLlave: true }]
    const { result } = renderHook(() => useTerminarEnLaCopa({ rondaId: 'r1', codigo: 'ABC', terminada: false }))
    await waitFor(() => expect(result.current.esCruceDeLlave).toBe(true))
    respuestas.cola = [{ ...COPA, esCruceDeLlave: false }]
    const sinLlave = renderHook(() => useTerminarEnLaCopa({ rondaId: 'r2', codigo: 'DEF', terminada: false }))
    await waitFor(() => expect(sinLlave.result.current.destinoEnLaCopa).not.toBeNull())
    expect(sinLlave.result.current.esCruceDeLlave).toBe(false)
  })

  it('la lectura del cruce falló (el torneo llega sin el campo): «no se sabe», nunca «no es»; releer lo dice igual (Fable v2 P2-1)', async () => {
    respuestas.cola = [COPA]
    const { result } = renderHook(() => useTerminarEnLaCopa({ rondaId: 'r3', codigo: 'GHI', terminada: false }))
    await waitFor(() => expect(result.current.destinoEnLaCopa).not.toBeNull())
    expect(result.current.esCruceDeLlave).toBeNull()
    let releida: boolean | null | undefined
    await act(async () => { releida = await result.current.releerCruceDeLlave() })
    expect(releida).toBeNull()
  })

  it('ronda libre o torneo de otro formato: «Ronda terminada» de siempre, sin navegar', async () => {
    for (const torneo of [null, { ...COPA, formato: 'stroke_play' }]) {
      respuestas.cola = [torneo]
      const { result, unmount } = renderHook(() => useTerminarEnLaCopa({ rondaId: 'r1', codigo: 'ABC', terminada: true }))
      await waitFor(() => expect(result.current.pantalla).toBe('resumen'))
      unmount()
    }
    expect(replace).not.toHaveBeenCalled()
  })

  it('la lectura al cargar falló (sin señal): reintenta UNA vez al terminar y, si es copa, va a su match', async () => {
    respuestas.cola = ['lanza', COPA]
    const { result, rerender } = renderHook((p: { terminada: boolean }) => useTerminarEnLaCopa({ rondaId: 'r1', codigo: 'ABC', terminada: p.terminada }), { initialProps: { terminada: false } })
    await waitFor(() => expect(respuestas.pedidos).toBe(1))
    await act(async () => {})
    expect(result.current.destinoEnLaCopa).toBeNull()
    rerender({ terminada: true })
    await waitFor(() => expect(replace).toHaveBeenCalledWith(MATCH))
    expect(respuestas.pedidos).toBe(2)
  })

  it('falla también al terminar: «Ronda terminada» (nunca pantalla en blanco ni espera sin fin) y no insiste', async () => {
    respuestas.cola = ['lanza']
    const { result } = renderHook(() => useTerminarEnLaCopa({ rondaId: 'r1', codigo: 'ABC', terminada: true }))
    await waitFor(() => expect(respuestas.pedidos).toBe(2))
    await waitFor(() => expect(result.current.pantalla).toBe('resumen'))
    await act(async () => {})
    expect(respuestas.pedidos).toBe(2)
    expect(replace).not.toHaveBeenCalled()
  })

  it('sin ronda cargada no lee nada', async () => {
    renderHook(() => useTerminarEnLaCopa({ rondaId: null, codigo: 'ABC', terminada: false }))
    await act(async () => {})
    expect(respuestas.pedidos).toBe(0)
  })
})

describe('useTerminarEnLaCopa — la navegación a la copa no llega (Fable LB-I P2-2)', () => {
  it('pasado el plazo sin salir de acá: «Ronda terminada», nunca «Abriendo…» para siempre; navega una sola vez', async () => {
    respuestas.cola = [COPA]
    const { result, rerender } = renderHook((p: { terminada: boolean }) => useTerminarEnLaCopa({ rondaId: 'r1', codigo: 'ABC', terminada: p.terminada }), { initialProps: { terminada: false } })
    await waitFor(() => expect(result.current.destinoEnLaCopa).toBe(MATCH))
    vi.useFakeTimers()
    try {
      rerender({ terminada: true })
      expect(result.current.pantalla).toBe('copa')
      expect(replace).toHaveBeenCalledTimes(1)
      act(() => { vi.advanceTimersByTime(PLAZO_ABRIR_LA_COPA_MS - 1) })
      expect(result.current.pantalla).toBe('copa')
      act(() => { vi.advanceTimersByTime(1) })
      expect(result.current.pantalla).toBe('resumen')
      rerender({ terminada: true })
      expect(replace).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('destinoDeLaRondaCerrada (Fable LB-I P1-1)', () => {
  const ronda = { id: 'r1', ronda_libre_jugadores: [] }
  it('copa sin tarjeta propia por guardar: la copa; por guardar o sin poder saberlo: la ronda; sin copa: la ronda', async () => {
    porGuardar.valor = false
    expect(await destinoDeLaRondaCerrada('ABC', MATCH, ronda, 'u1')).toBe(MATCH)
    porGuardar.valor = true
    expect(await destinoDeLaRondaCerrada('ABC', MATCH, ronda, 'u1')).toBe('/ronda-libre/ABC')
    porGuardar.valor = 'lanza'
    expect(await destinoDeLaRondaCerrada('ABC', MATCH, ronda, 'u1')).toBe('/ronda-libre/ABC')
    expect(await destinoDeLaRondaCerrada('ABC', null, ronda, 'u1')).toBe('/ronda-libre/ABC')
    // Sin la ronda cargada no se sabe: a la ronda, nunca a la copa (Fable LB-I v2 P2-1).
    porGuardar.valor = false
    expect(await destinoDeLaRondaCerrada('ABC', MATCH, null, 'u1')).toBe('/ronda-libre/ABC')
    porGuardar.valor = false
  })
})
