/**
 * A→B→A en una tarjeta de torneo (revisión Fable PR2, P1-1): el teléfono que vuelve a anotar repinta desde el servidor
 * por TURNO, también si nunca salió de 'anota' (estuvo sin señal todo el turno del otro) o si venía de 'entregando'.
 */
import { renderHook } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { tardiosPorRepintar, tarjetaDeVuelta, useTarjetaDeVuelta } from './useTarjetaDeVuelta'
import { tardiosUsadosDespuesDe } from '@/lib/data/anotador-de-tarjeta'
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
    expect(repintar).toHaveBeenCalledWith('vuelta')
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

// Revisión Fable (tardíos, 1ª vuelta): el organizador usó golpes que llegaron tarde; el anotador vigente no relee golpes
// con señal y al Finalizar reenviaba su pantalla vieja. El sello `tardios_usados_at` lo hace repintar.
describe('tardiosUsadosDespuesDe', () => {
  it('solo un sello MÁS NUEVO que el pintado cuenta', () => {
    expect(tardiosUsadosDespuesDe('2026-12-04T15:00:01+00:00', '2026-12-04T15:00:00+00:00')).toBe(true)
    expect(tardiosUsadosDespuesDe('2026-12-04T15:00:00+00:00', null)).toBe(true)
    expect(tardiosUsadosDespuesDe('2026-12-04T15:00:00+00:00', '2026-12-04T15:00:00+00:00')).toBe(false)
    // Un sondeo que salió antes de repintar y llegó tarde trae un sello viejo: no repinta otra vez.
    expect(tardiosUsadosDespuesDe('2026-12-04T14:59:00+00:00', '2026-12-04T15:00:00+00:00')).toBe(false)
    expect(tardiosUsadosDespuesDe(null, null)).toBe(false)
    expect(tardiosUsadosDespuesDe(null, '2026-12-04T15:00:00+00:00')).toBe(false)
  })
})

describe('tardiosPorRepintar', () => {
  const t = { estado: 'anota' as EstadoDelAnotador, sello: '2026-12-04T15:00:00+00:00', selloPintado: null, turnoPintado: 1, repintando: false }
  it('anota y el sello avanzó: repinta, AUNQUE haya cola (lo pendiente va encima al pintar)', () => {
    expect(tardiosPorRepintar(t)).toBe(true)
  })
  it('sello igual, ya repintando, sin pintar todavía o no anota: no', () => {
    expect(tardiosPorRepintar({ ...t, selloPintado: t.sello })).toBe(false)
    expect(tardiosPorRepintar({ ...t, repintando: true })).toBe(false)
    expect(tardiosPorRepintar({ ...t, turnoPintado: null })).toBe(false)
    expect(tardiosPorRepintar({ ...t, estado: 'desactivado' })).toBe(false)
  })
})

describe('useTarjetaDeVuelta — sello de tardíos', () => {
  type P = { sello: string | null; selloPintado: string | null }
  function montar(p: P) {
    const repintar = vi.fn(async () => {})
    const r = renderHook((q: P) => useTarjetaDeVuelta({
      estado: 'anota', turno: 1, turnoPintado: 1, repintando: false, hayPendientes: true, repintar, ...q,
    }), { initialProps: p })
    return { ...r, repintar }
  }
  it('cambia el sello: repinta (con cola en el teléfono)', () => {
    const { rerender, repintar } = montar({ sello: null, selloPintado: null })
    expect(repintar).not.toHaveBeenCalled()
    rerender({ sello: '2026-12-04T15:00:00+00:00', selloPintado: null })
    expect(repintar).toHaveBeenCalledTimes(1)
    expect(repintar).toHaveBeenCalledWith('tardios')
  })
  it('la misma situación no se pide dos veces (sin señal, cada pedido congelaría la pantalla); un sello nuevo sí', () => {
    const { rerender, repintar } = montar({ sello: '2026-12-04T15:00:00+00:00', selloPintado: null })
    expect(repintar).toHaveBeenCalledTimes(1)
    rerender({ sello: '2026-12-04T15:00:00+00:00', selloPintado: null })
    expect(repintar).toHaveBeenCalledTimes(1)
    rerender({ sello: '2026-12-04T15:05:00+00:00', selloPintado: null })
    expect(repintar).toHaveBeenCalledTimes(2)
  })
  it('sello igual al pintado: no repinta', () => {
    const { rerender, repintar } = montar({ sello: '2026-12-04T15:00:00+00:00', selloPintado: '2026-12-04T15:00:00+00:00' })
    rerender({ sello: '2026-12-04T15:00:00+00:00', selloPintado: '2026-12-04T15:00:00+00:00' })
    expect(repintar).not.toHaveBeenCalled()
  })
})
