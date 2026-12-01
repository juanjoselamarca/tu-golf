import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
/** Respuestas de `fetchTorneoDeLaTarjeta` en orden; 'lanza' = la base falla. */
const respuestas = vi.hoisted(() => ({ cola: [] as unknown[], pedidos: 0 }))
vi.mock('@/lib/data/tournaments/tarjetas-que-anoto', () => ({
  fetchTorneoDeLaTarjeta: async () => {
    respuestas.pedidos++
    const r = respuestas.cola.length > 1 ? respuestas.cola.shift() : respuestas.cola[0]
    if (r === 'lanza') throw new Error('Failed to fetch')
    return r
  },
}))

import { pantallaAlTerminar, useTerminarEnLaCopa } from '@/app/ronda-libre/[codigo]/score/hooks/useTerminarEnLaCopa'

const COPA = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
const MATCH = '/torneo/lb-open/en-vivo?match=g-3'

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
    const { result, rerender } = renderHook((p: { terminada: boolean }) => useTerminarEnLaCopa({ rondaId: 'r1', terminada: p.terminada }), { initialProps: { terminada: false } })
    await waitFor(() => expect(result.current.destinoEnLaCopa).toBe(MATCH))
    expect(result.current.pantalla).toBe('resumen')
    expect(replace).not.toHaveBeenCalled()
    rerender({ terminada: true })
    expect(result.current.pantalla).toBe('copa')
    await waitFor(() => expect(replace).toHaveBeenCalledWith(MATCH))
    expect(respuestas.pedidos).toBe(1) // leído al cargar: no va a la red al cerrar
  })

  it('ronda libre o torneo de otro formato: «Ronda terminada» de siempre, sin navegar', async () => {
    for (const torneo of [null, { ...COPA, formato: 'stroke_play' }]) {
      respuestas.cola = [torneo]
      const { result, unmount } = renderHook(() => useTerminarEnLaCopa({ rondaId: 'r1', terminada: true }))
      await waitFor(() => expect(result.current.pantalla).toBe('resumen'))
      unmount()
    }
    expect(replace).not.toHaveBeenCalled()
  })

  it('la lectura al cargar falló (sin señal): reintenta UNA vez al terminar y, si es copa, va a su match', async () => {
    respuestas.cola = ['lanza', COPA]
    const { result, rerender } = renderHook((p: { terminada: boolean }) => useTerminarEnLaCopa({ rondaId: 'r1', terminada: p.terminada }), { initialProps: { terminada: false } })
    await waitFor(() => expect(respuestas.pedidos).toBe(1))
    await act(async () => {})
    expect(result.current.destinoEnLaCopa).toBeNull()
    rerender({ terminada: true })
    await waitFor(() => expect(replace).toHaveBeenCalledWith(MATCH))
    expect(respuestas.pedidos).toBe(2)
  })

  it('falla también al terminar: «Ronda terminada» (nunca pantalla en blanco ni espera sin fin) y no insiste', async () => {
    respuestas.cola = ['lanza']
    const { result } = renderHook(() => useTerminarEnLaCopa({ rondaId: 'r1', terminada: true }))
    await waitFor(() => expect(respuestas.pedidos).toBe(2))
    await waitFor(() => expect(result.current.pantalla).toBe('resumen'))
    await act(async () => {})
    expect(respuestas.pedidos).toBe(2)
    expect(replace).not.toHaveBeenCalled()
  })

  it('sin ronda cargada no lee nada', async () => {
    renderHook(() => useTerminarEnLaCopa({ rondaId: null, terminada: false }))
    await act(async () => {})
    expect(respuestas.pedidos).toBe(0)
  })
})
