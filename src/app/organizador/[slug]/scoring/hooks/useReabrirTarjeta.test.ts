// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

const pedir = vi.fn()
const toast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => toast(...a) }))
vi.mock('@/lib/data/tournaments/reabrir-tarjeta', () => ({ pedirReabrirTarjeta: (...a: unknown[]) => pedir(...a) }))

import { useReabrirTarjeta, tituloReaperturaFallida } from './useReabrirTarjeta'

const match = { grupoId: 'g1', nombre: 'Match 1', codigo: 'ABC', cerrada: true, esDemo: false } as TarjetaDeGrupo
const onReabierta = vi.fn()
const onDesactualizado = vi.fn()

function montar() {
  return renderHook(() => useReabrirTarjeta({ tournamentId: 't1', tarjetas: [match], onReabierta, onDesactualizado }))
}

beforeEach(() => { pedir.mockReset(); toast.mockReset(); onReabierta.mockReset(); onDesactualizado.mockReset() })

describe('useReabrirTarjeta', () => {
  it('éxito: pinta la tarjeta abierta, relee la lista y cierra la hoja', async () => {
    pedir.mockResolvedValue({ estado: 'ok' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.tarjeta?.nombre).toBe('Match 1')
    await act(async () => { await h.result.current.confirmar() })
    expect(pedir).toHaveBeenCalledWith('t1', 'g1')
    expect(onReabierta).toHaveBeenCalledWith('g1')
    expect(onDesactualizado).toHaveBeenCalled()
    expect(h.result.current.tarjeta).toBeNull()
  })

  it('error: queda en la hoja con el mensaje, sin pintar nada; reintentar vuelve a pedir', async () => {
    pedir.mockResolvedValueOnce({ estado: 'error', mensaje: 'El torneo está cerrado. Reabre el torneo primero.', sinRespuesta: false })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    await act(async () => { await h.result.current.confirmar() })
    expect(h.result.current.envio).toEqual({ estado: 'error', mensaje: 'El torneo está cerrado. Reabre el torneo primero.' })
    expect(onReabierta).not.toHaveBeenCalled()
    pedir.mockResolvedValueOnce({ estado: 'ok' })
    await act(async () => { await h.result.current.confirmar() })
    expect(pedir).toHaveBeenCalledTimes(2)
    expect(onReabierta).toHaveBeenCalledWith('g1')
  })

  it('sin señal: relee la lista (pudo haber entrado) y lo dice en la hoja', async () => {
    pedir.mockResolvedValue({ estado: 'error', mensaje: 'Sin señal. Prueba de nuevo.', sinRespuesta: true })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    await act(async () => { await h.result.current.confirmar() })
    expect(onDesactualizado).toHaveBeenCalled()
    expect(h.result.current.envio.estado).toBe('error')
  })

  it('doble toque: un solo pedido en vuelo', async () => {
    let soltar: (v: unknown) => void = () => {}
    pedir.mockReturnValue(new Promise((r) => { soltar = r }))
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    let p1: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.confirmar() })
    expect(h.result.current.envio.estado).toBe('enviando')
    await act(async () => { await h.result.current.confirmar() })
    expect(pedir).toHaveBeenCalledTimes(1)
    await act(async () => { soltar({ estado: 'ok' }); await p1 })
  })

  it('error con la hoja ya cerrada: aviso (toast), nunca en silencio', async () => {
    let soltar: (v: unknown) => void = () => {}
    pedir.mockReturnValue(new Promise((r) => { soltar = r }))
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    let p1: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.confirmar() })
    act(() => h.result.current.cerrar())
    await act(async () => { soltar({ estado: 'error', mensaje: 'No se pudo reabrir la tarjeta. Intenta de nuevo.', sinRespuesta: false }); await p1 })
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', title: tituloReaperturaFallida('Match 1') }))
  })
})
