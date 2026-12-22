// @vitest-environment jsdom
// Borrar antes del inicio a quien está en la llave: la base no deja (23503) y el organizador lee qué hacer, sin Sentry.
import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn(), showWarning: vi.fn(), showSuccess: vi.fn() }))
const borrar = vi.hoisted(() => vi.fn())
const captura = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/hooks/useConfirmModal', () => ({ useConfirmModal: () => ({ confirm: vi.fn(), modalProps: {} }) }))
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
