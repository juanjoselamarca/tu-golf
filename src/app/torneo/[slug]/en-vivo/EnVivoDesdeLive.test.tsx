/**
 * P2-2: si el servidor no pudo armar el en vivo de un visor sin sesión, el navegador lo arma desde
 * `/api/torneo/[slug]/live` (la misma respuesta cacheada del polling) y reintenta solo.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ResultadoTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'

const respuestas: ResultadoTorneoEnVivo[] = []
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({
  loadTorneoEnVivo: vi.fn(async () => respuestas.shift() ?? { status: 'transient' }),
}))
vi.mock('./LiveView', () => ({
  default: ({ tournament, audiencia, hoyosDeLasTarjetas }: { tournament: { name: string }; audiencia: string; hoyosDeLasTarjetas?: { base: unknown[] } }) =>
    <><p>LIVEVIEW {tournament.name} {audiencia}</p><p>HOYOS {hoyosDeLasTarjetas?.base.length}</p></>,
}))

import { loadTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import EnVivoDesdeLive from './EnVivoDesdeLive'

const ok = { status: 'ok', edadSegundos: 0, data: {
  tournament: { slug: 'copa', name: 'Copa Verano' }, players: [], teams: [], categories: [], groups: [],
  hoyosDeLasTarjetas: { base: [{ numero: 1, par: 4, stroke_index: 1 }] },
} } as unknown as ResultadoTorneoEnVivo

beforeEach(() => { respuestas.length = 0; vi.useFakeTimers(); vi.mocked(loadTorneoEnVivo).mockClear() })
afterEach(() => vi.useRealTimers())

describe('EnVivoDesdeLive', () => {
  it('mientras /live no responde dice que está cargando; reintenta solo y pinta el en vivo del anónimo', async () => {
    respuestas.push({ status: 'transient' }, ok)
    render(<EnVivoDesdeLive slug="copa" />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('status').textContent).toMatch(/Cargando el marcador/)
    await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
    expect(screen.getByText('LIVEVIEW Copa Verano player')).toBeTruthy()
    expect(screen.getByText('HOYOS 1')).toBeTruthy() // sin ellos, en un torneo terminado no se abre ninguna tarjeta
    expect(loadTorneoEnVivo).toHaveBeenCalledWith('copa')
  })
  it('backoff 5 → 10 → 20 → 40 s (tope 60); tras 4 fallos dice que no pudo y ofrece «Reintentar» (≥ 44 px)', async () => {
    const llamadas = () => vi.mocked(loadTorneoEnVivo).mock.calls.length
    render(<EnVivoDesdeLive slug="copa" />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(llamadas()).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(4999) })
    expect(llamadas()).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(llamadas()).toBe(2) // 5 s
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(llamadas()).toBe(3) // +10 s
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect(llamadas()).toBe(4) // +20 s: cuarto fallo
    expect(screen.getByRole('status').textContent).toMatch(/No pudimos cargar el marcador/)
    const boton = screen.getByRole('button', { name: 'Reintentar' })
    expect(parseInt(boton.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    await act(async () => { await vi.advanceTimersByTimeAsync(40_000) })
    expect(llamadas()).toBe(5) // +40 s
    await act(async () => { await vi.advanceTimersByTimeAsync(59_999) })
    expect(llamadas()).toBe(5)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(llamadas()).toBe(6) // tope 60 s
    // «Reintentar» pide al tiro y, si responde, pinta el en vivo.
    respuestas.push(ok)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })); await vi.advanceTimersByTimeAsync(0) })
    expect(llamadas()).toBe(7)
    expect(screen.getByText('LIVEVIEW Copa Verano player')).toBeTruthy()
    // Con el en vivo pintado no se sigue pidiendo.
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
    expect(llamadas()).toBe(7)
  })
  it('«Reintentar» con un reintento automático en vuelo no abre otro ni encadena dos esperas', async () => {
    const llamadas = () => vi.mocked(loadTorneoEnVivo).mock.calls.length
    render(<EnVivoDesdeLive slug="copa" />)
    await act(async () => { await vi.advanceTimersByTimeAsync(5000 + 10_000 + 20_000) })
    expect(llamadas()).toBe(4)
    // El 5.º pedido (automático, a los 40 s) queda colgado con «Reintentar» a la vista.
    let soltar: (r: ResultadoTorneoEnVivo) => void = () => {}
    vi.mocked(loadTorneoEnVivo).mockImplementationOnce(() => new Promise((r) => { soltar = r }))
    await act(async () => { await vi.advanceTimersByTimeAsync(40_000) })
    expect(llamadas()).toBe(5)
    const boton = screen.getByRole('button', { name: 'Reintentando…' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    await act(async () => { fireEvent.click(boton); fireEvent.click(boton); await vi.advanceTimersByTimeAsync(0) })
    expect(llamadas()).toBe(5)
    // Falla: UNA espera (60 s, el 5.º fallo), no dos cadenas.
    await act(async () => { soltar({ status: 'transient' }); await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(llamadas()).toBe(6)
    await act(async () => { await vi.advanceTimersByTimeAsync(59_999) })
    expect(llamadas()).toBe(6)
  })
  it('si el slug cambia con un pedido en vuelo, la respuesta vieja no se pinta bajo la URL nueva', async () => {
    let soltarViejo: (r: ResultadoTorneoEnVivo) => void = () => {}
    vi.mocked(loadTorneoEnVivo)
      .mockImplementationOnce(() => new Promise((r) => { soltarViejo = r }))
      .mockImplementationOnce(async () => ({ ...ok, data: { ...(ok as { data: object }).data, tournament: { slug: 'otra', name: 'Copa Otoño' } } }) as unknown as ResultadoTorneoEnVivo)
    const { rerender } = render(<EnVivoDesdeLive slug="copa" />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    rerender(<EnVivoDesdeLive slug="otra" />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(loadTorneoEnVivo).toHaveBeenLastCalledWith('otra')
    await act(async () => { soltarViejo(ok); await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByText('LIVEVIEW Copa Otoño player')).toBeTruthy()
    expect(screen.queryByText(/Copa Verano/)).toBeNull()
  })
})
