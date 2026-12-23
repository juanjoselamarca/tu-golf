// @vitest-environment jsdom
// Borrar antes del inicio va a la ruta de la inscripción (que desarma la llave si hace falta) y el DQ pide el motivo
// con el modal de la app, nunca con window.prompt.
import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn(), showWarning: vi.fn(), showSuccess: vi.fn() }))
const pedirTexto = vi.hoisted(() => vi.fn(async () => '' as string | null))
const captura = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/hooks/useConfirmModal', () => ({ useConfirmModal: () => ({ confirm: vi.fn(async () => true), pedirTexto, modalProps: {} }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: captura }))
vi.mock('@/lib/data/tournaments/players', () => ({ listInscritosDelPanel: vi.fn(async () => []) }))

import { usePlayers } from './usePlayers'
import { MENSAJE_LLAVE_DESARMADA } from '@/lib/data/tournaments/llave-errores'

const responderCon = (status: number, cuerpo: unknown) => {
  const f = vi.fn(async (..._a: unknown[]) => ({ ok: status < 400, status, json: async () => cuerpo }))
  vi.stubGlobal('fetch', f)
  return f
}

describe('usePlayers · borrar antes del inicio', () => {
  const iniciales = [{ id: 'a', status: 'approved', player_name: 'Jugador 1' }] as never[]
  const montar = () => renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: iniciales }))
  afterEach(() => { vi.unstubAllGlobals(); toast.showError.mockReset(); toast.showWarning.mockReset() })

  it('va a DELETE de la inscripción; si desarmó la llave, lo avisa', async () => {
    const f = responderCon(200, { ok: true, llaveDesarmada: true })
    const { result } = montar()
    let hecho: boolean | undefined
    await act(async () => { hecho = await result.current.withdrawPlayer('a', false) })
    expect(hecho).toBe(true)
    expect(f.mock.calls[0]).toEqual(['/api/torneos/s/players/a/inscripcion', { method: 'DELETE' }])
    expect(toast.showWarning).toHaveBeenCalledWith('Jugador eliminado', MENSAJE_LLAVE_DESARMADA)
  })

  it('sin llave: no avisa nada de la llave', async () => {
    responderCon(200, { ok: true, llaveDesarmada: false })
    const { result } = montar()
    await act(async () => { await result.current.withdrawPlayer('a', false) })
    expect(toast.showWarning).not.toHaveBeenCalled()
  })

  it('409 (el torneo ya empezó): muestra el texto del servidor, devuelve false y no va a Sentry', async () => {
    responderCon(409, { error: 'El torneo ya empezó: retira al jugador con WD.' })
    const { result } = montar()
    let hecho: boolean | undefined
    await act(async () => { hecho = await result.current.withdrawPlayer('a', false) })
    expect(hecho).toBe(false)
    expect(toast.showError).toHaveBeenCalledWith('No se pudo eliminar', 'El torneo ya empezó: retira al jugador con WD.')
    expect(captura).not.toHaveBeenCalled()
  })
})

describe('usePlayers · DQ con el modal de la app', () => {
  const iniciales = [{ id: 'a', status: 'approved', player_name: 'Jugador 1' }] as never[]
  const montar = () => renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: iniciales }))
  afterEach(() => { vi.unstubAllGlobals(); pedirTexto.mockReset(); pedirTexto.mockResolvedValue('') })

  it('pide el motivo con pedirTexto y lo manda', async () => {
    pedirTexto.mockResolvedValueOnce('Firmó mal la tarjeta')
    const f = responderCon(200, { success: true, status: 'disqualified' })
    const { result } = montar()
    await act(async () => { await result.current.disqualifyPlayer('a') })
    expect(pedirTexto).toHaveBeenCalledWith(expect.objectContaining({ campo: expect.objectContaining({ etiqueta: 'Motivo (opcional)' }) }))
    expect(JSON.parse((f.mock.calls[0][1] as { body: string }).body)).toMatchObject({ action: 'disqualify_player', reason: 'Firmó mal la tarjeta' })
  })

  it('cancelar no descalifica', async () => {
    pedirTexto.mockResolvedValueOnce(null)
    const f = responderCon(200, {})
    const { result } = montar()
    await act(async () => { await result.current.disqualifyPlayer('a') })
    expect(f).not.toHaveBeenCalled()
  })
})

describe('usePlayers · el toast del WD/DQ en una llave dice qué pasó con el match (requisito del 4b)', () => {
  const iniciales = [
    { id: 'a', status: 'approved', player_name: 'Jugador Uno' },
    { id: 'r', status: 'approved', player_name: 'Diego Soto' },
  ] as never[]
  const responder = (cuerpo: unknown) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => cuerpo })))
  afterEach(() => { vi.unstubAllGlobals(); toast.showSuccess.mockReset(); toast.showWarning.mockReset() })
  const montar = () => renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: iniciales }))

  it('WD que adjudica: nombra al rival que pasa por walkover', async () => {
    responder({ success: true, status: 'withdrawn', llave: { efecto: 'adjudicado', rival: 'r', decision: 'walkover' } })
    const { result } = montar()
    await act(async () => { await result.current.withdrawPlayer('a', true) })
    expect(toast.showSuccess).toHaveBeenCalledWith('Jugador retirado (WD)', 'Diego Soto pasa por walkover.')
  })

  it('WD de quien espera rival: su próximo rival pasa por walkover', async () => {
    responder({ success: true, status: 'withdrawn', llave: { efecto: 'espera_rival' } })
    const { result } = montar()
    await act(async () => { await result.current.withdrawPlayer('a', true) })
    expect(toast.showSuccess).toHaveBeenCalledWith('Jugador retirado (WD)', 'Su próximo rival pasa por walkover.')
  })

  it('DQ que queda al comité: aviso (warning) que lleva a la pestaña Llave', async () => {
    responder({ success: true, status: 'disqualified', llave: { efecto: 'al_comite' } })
    const { result } = montar()
    await act(async () => { await result.current.disqualifyPlayer('a') })
    expect(toast.showWarning).toHaveBeenCalledWith('Jugador descalificado (DQ)', 'Decide su match en la pestaña Llave.')
    expect(toast.showSuccess).not.toHaveBeenCalledWith('Jugador descalificado (DQ)', expect.anything())
  })

  it('sin llave en la respuesta: el toast de siempre', async () => {
    responder({ success: true, status: 'withdrawn' })
    const { result } = montar()
    await act(async () => { await result.current.withdrawPlayer('a', true) })
    expect(toast.showSuccess).toHaveBeenCalledWith('Jugador retirado (WD)', 'Jugador Uno fue marcado como retirado.')
  })
})
