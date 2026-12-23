// @vitest-environment jsdom
// Borrar antes del inicio a quien está en la llave: la base no deja (23503) y el organizador lee qué hacer, sin Sentry.
import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn(), showWarning: vi.fn(), showSuccess: vi.fn() }))
const borrar = vi.hoisted(() => vi.fn())
const captura = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/hooks/useConfirmModal', () => ({ useConfirmModal: () => ({ confirm: vi.fn(async () => true), modalProps: {} }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: captura }))
vi.mock('@/lib/data/tournaments/players', () => ({ deletePlayer: borrar, listInscritosDelPanel: vi.fn(async () => []) }))
vi.mock('@/lib/data/tournaments/groups', () => ({ esErrorGruposFijos: () => false }))

import { usePlayers } from './usePlayers'
import { ErrorJugadorEnLaLlave, MENSAJE_JUGADOR_EN_LA_LLAVE } from '@/lib/data/tournaments/llave-errores'

describe('usePlayers · borrar a quien está en la llave', () => {
  it('muestra el texto de la llave, devuelve false y no lo manda a Sentry', async () => {
    borrar.mockRejectedValueOnce(new ErrorJugadorEnLaLlave())
    const iniciales = [{ id: 'a', status: 'approved', player_name: 'Jugador 1' }] as never[]
    const { result } = renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: iniciales }))
    let hecho: boolean | undefined
    await act(async () => { hecho = await result.current.withdrawPlayer('a', false) })
    expect(hecho).toBe(false)
    expect(toast.showError).toHaveBeenCalledWith('No se puede eliminar', MENSAJE_JUGADOR_EN_LA_LLAVE)
    expect(captura).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'organizador-jugadores.eliminar' }))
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
    vi.stubGlobal('prompt', vi.fn(() => ''))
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
