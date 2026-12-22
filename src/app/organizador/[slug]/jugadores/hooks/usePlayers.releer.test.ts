// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn(), showWarning: vi.fn(), showSuccess: vi.fn() }))
const listar = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/hooks/useConfirmModal', () => ({ useConfirmModal: () => ({ confirm: vi.fn(), modalProps: {} }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/tournaments/players', () => ({ deletePlayer: vi.fn(), listInscritosDelPanel: listar }))
vi.mock('@/lib/data/tournaments/groups', () => ({ esErrorGruposFijos: () => false }))

import { usePlayers } from './usePlayers'

// 07-dic (Ryder de Juanjo): al volver con «atrás» desde la Hoja de salida el navegador restauró la página con la
// lista de su primera carga (vacía) y el panel quedó en «0 inscritos» con 12 inscritos en la base.
describe('usePlayers · lista vieja del servidor', () => {
  it('al montar relee los inscritos: la lista restaurada vacía no se queda', async () => {
    const doce = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, status: 'approved' }))
    listar.mockResolvedValueOnce(doce)
    const { result } = renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: [] }))
    expect(result.current.players).toHaveLength(0)
    await waitFor(() => expect(result.current.players).toHaveLength(12))
    expect(listar).toHaveBeenCalledWith(expect.anything(), 'T')
  })

  it('si la relectura falla conserva la lista que trajo y avisa (nunca la vacía)', async () => {
    listar.mockRejectedValueOnce(new Error('red'))
    const iniciales = [{ id: 'a', status: 'approved' }] as never[]
    const { result } = renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: iniciales }))
    await waitFor(() => expect(toast.showError).toHaveBeenCalledWith('No se pudo actualizar', expect.any(String)))
    expect(result.current.players).toEqual(iniciales)
  })
})
