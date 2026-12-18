import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { confirmarTees, useConfirmarTeesSugeridos } from './useConfirmarTeesSugeridos'

const lista = Array.from({ length: 9 }, (_, i) => ({ playerId: `j${i + 1}`, teeId: 't-azul' }))

describe('confirmarTees', () => {
  it('guarda cada uno una sola vez, con a lo más 4 a la vez', async () => {
    const vistos: string[] = []
    let activos = 0
    let maximo = 0
    const fallidos = await confirmarTees(lista, async (t) => {
      activos++; maximo = Math.max(maximo, activos)
      await new Promise((r) => setTimeout(r, 1))
      vistos.push(t.playerId); activos--
    })
    expect(fallidos).toBe(0)
    expect(vistos.sort()).toEqual(lista.map((t) => t.playerId).sort())
    expect(maximo).toBeLessThanOrEqual(4)
  })

  it('uno que falla no corta a los demás: se cuentan los fallidos', async () => {
    const guardados: string[] = []
    const fallidos = await confirmarTees(lista, async (t) => {
      if (t.playerId === 'j3' || t.playerId === 'j7') throw new Error('Demasiados cambios')
      guardados.push(t.playerId)
    })
    expect(fallidos).toBe(2)
    expect(guardados).toHaveLength(7)
  })

  it('lista vacía: no guarda nada', async () => {
    expect(await confirmarTees([], async () => { throw new Error('no') })).toBe(0)
  })
})

describe('useConfirmarTeesSugeridos', () => {
  it('marca «confirmando» mientras guarda y deja los fallidos', async () => {
    let soltar: () => void = () => {}
    const espera = new Promise<void>((r) => { soltar = r })
    const { result } = renderHook(() => useConfirmarTeesSugeridos(async (t) => {
      await espera
      if (t.playerId === 'j1') throw new Error('x')
    }))
    let fin: Promise<void> = Promise.resolve()
    act(() => { fin = result.current.confirmar(lista.slice(0, 2)) })
    expect(result.current.confirmando).toBe(true)
    await act(async () => { soltar(); await fin })
    expect(result.current.confirmando).toBe(false)
    expect(result.current.fallidos).toBe(1)
  })
})
