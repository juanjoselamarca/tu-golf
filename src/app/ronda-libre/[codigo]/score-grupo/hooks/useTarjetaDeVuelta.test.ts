/**
 * A→B→A en una tarjeta de torneo (revisión Fable PR2, P1-1): el teléfono que vuelve a anotar repinta desde el servidor
 * por TURNO, también si nunca salió de 'anota' (estuvo sin señal todo el turno del otro) o si venía de 'entregando'.
 */
import { renderHook } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { tarjetaDeVuelta, useTarjetaDeVuelta } from './useTarjetaDeVuelta'
import type { EstadoDelAnotador } from '@/golf/ronda-libre/permisos'

type Props = { estado: EstadoDelAnotador; turno: number | null; turnoPintado: number | null; hayPendientes: boolean; repintando: boolean }
const base: Props = { estado: 'anota', turno: 2, turnoPintado: 0, hayPendientes: false, repintando: false }

describe('tarjetaDeVuelta', () => {
  it('anota con un turno mayor que el pintado y la cola vacía: vuelve', () => {
    expect(tarjetaDeVuelta(base)).toBe(true)
  })
  it('mismo turno, cola con golpes, ya repintando, todavía entregando o fuera de torneo: no', () => {
    expect(tarjetaDeVuelta({ ...base, turno: 0 })).toBe(false)
    expect(tarjetaDeVuelta({ ...base, hayPendientes: true })).toBe(false)
    expect(tarjetaDeVuelta({ ...base, repintando: true })).toBe(false)
    expect(tarjetaDeVuelta({ ...base, estado: 'entregando' })).toBe(false)
    expect(tarjetaDeVuelta({ ...base, estado: 'desactivado' })).toBe(false)
    expect(tarjetaDeVuelta({ ...base, turno: null })).toBe(false)
    expect(tarjetaDeVuelta({ ...base, turnoPintado: null })).toBe(false)
  })
})

describe('useTarjetaDeVuelta', () => {
  it('A nunca salió de «anota» (sin señal en el turno de B): al conocer el turno nuevo repinta una vez', () => {
    const repintar = vi.fn(async () => {})
    const { rerender } = renderHook((p: Props) => useTarjetaDeVuelta({ ...p, repintar }), { initialProps: { ...base, turno: 0 } })
    expect(repintar).not.toHaveBeenCalled()
    rerender({ ...base, turno: 2 })
    expect(repintar).toHaveBeenCalledTimes(1)
    // Repintando y después con el turno nuevo ya pintado: no vuelve a pedir.
    rerender({ ...base, turno: 2, repintando: true })
    rerender({ ...base, turno: 2, turnoPintado: 2 })
    expect(repintar).toHaveBeenCalledTimes(1)
  })

  it('venía de «entregando»: repinta recién cuando la cola quedó vacía', () => {
    const repintar = vi.fn(async () => {})
    const { rerender } = renderHook((p: Props) => useTarjetaDeVuelta({ ...p, repintar }), {
      initialProps: { ...base, estado: 'entregando', hayPendientes: true },
    })
    rerender({ ...base, hayPendientes: true })
    expect(repintar).not.toHaveBeenCalled()
    rerender({ ...base, hayPendientes: false })
    expect(repintar).toHaveBeenCalledTimes(1)
  })
})
