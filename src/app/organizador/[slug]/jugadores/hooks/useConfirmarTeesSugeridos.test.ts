import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { enviarConfirmacion, PAUSA_POR_DEFECTO_MS, useConfirmarTeesSugeridos } from './useConfirmarTeesSugeridos'
import { MENSAJE_NO_SE_CONFIRMARON, MENSAJE_TEES_TORNEO_YA_EMPEZO } from '@/lib/torneo/confirmar-tees'

const courseTees: CourseTeeRow[] = [
  { id: 'azul-m', nombre: 'Azul', rating: 71.9, slope: 132, yardaje_total: 6573, genero: 'M' },
  { id: 'negras-m', nombre: 'Negras', rating: 73.8, slope: 140, yardaje_total: 6810, genero: 'M' },
]
const players = [
  { id: 'j1', status: 'approved', genero: 'M', tee_id: null },
  { id: 'j2', status: 'approved', genero: 'M', tee_id: null },
  { id: 'j5', status: 'approved', genero: 'M', tee_id: 'negras-m' },
  { id: 'j7', status: 'pending', genero: 'M', tee_id: null },
]
const responder = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status, headers }))

function montar(activo = true, onConfirmados = vi.fn()) {
  return { onConfirmados, ...renderHook(() => useConfirmarTeesSugeridos({ slug: 'copa', players, tournamentTeesGlobal: 'Azul', courseTees, activo, onConfirmados })) }
}

describe('useConfirmarTeesSugeridos', () => {
  beforeEach(() => { vi.restoreAllMocks() })
  afterEach(() => { vi.useRealTimers() })

  it('pendientes: solo los aprobados con tee sugerido; nada si no está activo', () => {
    expect(montar().result.current.pendientes).toEqual([{ playerId: 'j1', teeId: 'azul-m' }, { playerId: 'j2', teeId: 'azul-m' }])
    expect(montar(false).result.current.pendientes).toEqual([])
  })

  it('confirma en UNA petición y aplica el tee REAL que devuelve el servidor', async () => {
    const fetchMock = responder(200, { ok: true, tees: [{ player_id: 'j1', tee_id: 'azul-m' }] })
    const { result, onConfirmados } = montar()
    await act(async () => { await result.current.confirmar() })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/torneos/copa/players/tees', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ tees: [{ player_id: 'j1', tee_id: 'azul-m' }, { player_id: 'j2', tee_id: 'azul-m' }] }),
    }))
    expect(onConfirmados).toHaveBeenCalledWith([{ playerId: 'j1', teeId: 'azul-m' }])
    expect(result.current.error).toBeNull()
  })

  it('otro organizador ya le eligió negras a j2: se aplica su tee (no queda pendiente para siempre)', async () => {
    responder(200, { ok: true, tees: [{ player_id: 'j1', tee_id: 'azul-m' }, { player_id: 'j2', tee_id: 'negras-m' }] })
    const { result, onConfirmados } = montar()
    await act(async () => { await result.current.confirmar() })
    expect(onConfirmados).toHaveBeenCalledWith([{ playerId: 'j1', teeId: 'azul-m' }, { playerId: 'j2', teeId: 'negras-m' }])
  })

  it('escritura parcial (500 con tees): aplica lo guardado Y muestra el error', async () => {
    responder(500, { error: MENSAJE_NO_SE_CONFIRMARON, tees: [{ player_id: 'j1', tee_id: 'azul-m' }] })
    const { result, onConfirmados } = montar()
    await act(async () => { await result.current.confirmar() })
    expect(onConfirmados).toHaveBeenCalledWith([{ playerId: 'j1', teeId: 'azul-m' }])
    expect(result.current.error).toBe(MENSAJE_NO_SE_CONFIRMARON)
  })

  it('429: muestra el mensaje real y deja el botón en pausa hasta que se libera el tope', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const reset = new Date(Date.now() + 30_000).toISOString()
    responder(429, { error: 'Demasiados cambios seguidos. Espera unos minutos y vuelve a intentar.' }, { 'X-RateLimit-Reset': reset })
    const { result, onConfirmados } = montar()
    await act(async () => { await result.current.confirmar() })
    expect(result.current.error).toBe('Demasiados cambios seguidos. Espera unos minutos y vuelve a intentar.')
    expect(result.current.enPausa).toBe(true)
    expect(onConfirmados).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(31_000) })
    expect(result.current.enPausa).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('409 porque el torneo ya empezó: es terminal, el botón desaparece hasta recargar (no se reintenta)', async () => {
    const fetchMock = responder(409, { error: MENSAJE_TEES_TORNEO_YA_EMPEZO })
    const { result } = montar()
    await act(async () => { await result.current.confirmar() })
    expect(result.current.pendientes).toEqual([])
    expect(result.current.error).toBe(MENSAJE_TEES_TORNEO_YA_EMPEZO)
    await act(async () => { await result.current.confirmar() })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('error del servidor con frase: se muestra tal cual, sin pausa; un código técnico no se muestra', async () => {
    responder(409, { error: 'Ese tee no es de la cancha del torneo. Elige otro.' })
    const { result } = montar()
    await act(async () => { await result.current.confirmar() })
    expect(result.current).toMatchObject({ error: 'Ese tee no es de la cancha del torneo. Elige otro.', enPausa: false })
    responder(400, { error: 'invalid_body' })
    await act(async () => { await result.current.confirmar() })
    expect(result.current.error).toBe(MENSAJE_NO_SE_CONFIRMARON)
  })
})

describe('enviarConfirmacion', () => {
  beforeEach(() => { vi.restoreAllMocks() })

  it('sin señal: el mensaje para el organizador', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await enviarConfirmacion('s', [{ playerId: 'a', teeId: 'b' }])).toEqual({ ok: false, mensaje: MENSAJE_NO_SE_CONFIRMARON, pausaMs: null, tees: [], terminal: false })
  })

  it('429 sin hora de liberación: pausa por defecto', async () => {
    responder(429, { error: 'Demasiados cambios seguidos. Espera unos minutos y vuelve a intentar.' })
    expect(await enviarConfirmacion('s', [{ playerId: 'a', teeId: 'b' }])).toMatchObject({ ok: false, pausaMs: PAUSA_POR_DEFECTO_MS })
  })
})
