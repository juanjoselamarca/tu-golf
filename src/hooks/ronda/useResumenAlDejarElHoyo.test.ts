import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const triggerRoundUpdatePush = vi.fn()
vi.mock('@/lib/round-notifications', () => ({
  triggerRoundUpdatePush: (...a: unknown[]) => triggerRoundUpdatePush(...a),
}))

import { useResumenAlDejarElHoyo } from './useResumenAlDejarElHoyo'

type Props = { activo: boolean; idx: number; enviarPendiente: () => Promise<unknown>; sinEnviar?: boolean }

function montar(inicial: Props) {
  return renderHook((p: Props) => useResumenAlDejarElHoyo({
    codigo: 'ABC123', activo: p.activo, currentHoleIdx: p.idx, enviarPendiente: p.enviarPendiente, jugadorId: 'j-1',
    sinEnviar: p.sinEnviar ?? false,
  }), { initialProps: inicial })
}

const listo = () => vi.fn(async () => {})

beforeEach(() => { triggerRoundUpdatePush.mockReset() })

describe('useResumenAlDejarElHoyo', () => {
  it('al pasar al hoyo siguiente pide el resumen después de que lo pendiente llega al servidor', async () => {
    let llegar: () => void = () => {}
    const enviarPendiente = vi.fn(() => new Promise<void>(res => { llegar = res }))
    const h = montar({ activo: true, idx: 0, enviarPendiente })
    h.rerender({ activo: true, idx: 1, enviarPendiente })
    expect(enviarPendiente).toHaveBeenCalledTimes(1)
    await act(async () => {})
    expect(triggerRoundUpdatePush).not.toHaveBeenCalled()
    await act(async () => { llegar() })
    expect(triggerRoundUpdatePush).toHaveBeenCalledTimes(1)
    expect(triggerRoundUpdatePush).toHaveBeenCalledWith('ABC123', { jugadorId: 'j-1' })
  })

  it('abrir el scorer en un hoyo avanzado no pide nada', async () => {
    const enviarPendiente = listo()
    const h = montar({ activo: false, idx: 0, enviarPendiente })
    h.rerender({ activo: true, idx: 6, enviarPendiente })
    await act(async () => {})
    expect(enviarPendiente).not.toHaveBeenCalled()
    expect(triggerRoundUpdatePush).not.toHaveBeenCalled()
  })

  it('volver a un hoyo anterior no pide; volver a avanzar sí (el servidor no repite un hoyo ya avisado)', async () => {
    const enviarPendiente = listo()
    const h = montar({ activo: true, idx: 4, enviarPendiente })
    h.rerender({ activo: true, idx: 2, enviarPendiente })
    await act(async () => {})
    expect(triggerRoundUpdatePush).not.toHaveBeenCalled()
    h.rerender({ activo: true, idx: 4, enviarPendiente })
    await act(async () => {})
    expect(triggerRoundUpdatePush).toHaveBeenCalledTimes(1)
  })

  it('un rerender en el mismo hoyo (cada golpe) no pide nada', async () => {
    const enviarPendiente = listo()
    const h = montar({ activo: true, idx: 3, enviarPendiente })
    h.rerender({ activo: true, idx: 3, enviarPendiente: listo() })
    h.rerender({ activo: true, idx: 3, enviarPendiente: listo() })
    await act(async () => {})
    expect(triggerRoundUpdatePush).not.toHaveBeenCalled()
  })

  it('con el envío fallido pide igual: el servidor lee lo que tiene y decide', async () => {
    const enviarPendiente = vi.fn(async () => { throw new Error('sin red') })
    const h = montar({ activo: true, idx: 0, enviarPendiente })
    h.rerender({ activo: true, idx: 1, enviarPendiente })
    await act(async () => {})
    expect(triggerRoundUpdatePush).toHaveBeenCalledTimes(1)
  })

  it('desde un hoyo fuera de la ronda, entrar al primero no pide nada', async () => {
    const enviarPendiente = listo()
    const h = montar({ activo: true, idx: -1, enviarPendiente })
    h.rerender({ activo: true, idx: 0, enviarPendiente })
    await act(async () => {})
    expect(triggerRoundUpdatePush).not.toHaveBeenCalled()
  })

  it('con la tarjeta inactiva (ronda cerrada) no pide nada al moverse', async () => {
    const enviarPendiente = listo()
    const h = montar({ activo: false, idx: 0, enviarPendiente })
    h.rerender({ activo: false, idx: 1, enviarPendiente })
    await act(async () => {})
    expect(triggerRoundUpdatePush).not.toHaveBeenCalled()
  })

  it('sin señal al dejar el hoyo: cuando lo pendiente llega, pide el resumen otra vez', async () => {
    const enviarPendiente = listo()
    const h = montar({ activo: true, idx: 7, enviarPendiente })
    h.rerender({ activo: true, idx: 8, enviarPendiente, sinEnviar: true })
    await act(async () => {})
    expect(triggerRoundUpdatePush).toHaveBeenCalledTimes(1)
    h.rerender({ activo: true, idx: 8, enviarPendiente, sinEnviar: true })
    await act(async () => {})
    expect(triggerRoundUpdatePush).toHaveBeenCalledTimes(1)
    h.rerender({ activo: true, idx: 8, enviarPendiente, sinEnviar: false })
    await act(async () => {})
    expect(triggerRoundUpdatePush).toHaveBeenCalledTimes(2)
    expect(enviarPendiente).toHaveBeenCalledTimes(2)
  })

  it('lo pendiente que llega con la tarjeta inactiva no pide nada', async () => {
    const enviarPendiente = listo()
    const h = montar({ activo: true, idx: 3, enviarPendiente, sinEnviar: true })
    h.rerender({ activo: false, idx: 3, enviarPendiente, sinEnviar: false })
    await act(async () => {})
    expect(triggerRoundUpdatePush).not.toHaveBeenCalled()
  })
})
