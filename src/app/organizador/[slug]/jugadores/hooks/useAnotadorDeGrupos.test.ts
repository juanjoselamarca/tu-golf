// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const showError = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const setGroupsAnotador = vi.fn(async (..._a: unknown[]) => {})
vi.mock('@/lib/data/tournaments/groups', () => ({ setGroupsAnotador: (...a: unknown[]) => setGroupsAnotador(...a) }))

import { useAnotadorDeGrupos } from './useAnotadorDeGrupos'

const H8 = '2026-12-10T11:00:00.000Z'
const grupo = (id: string, ids: string[], anotador: string | null = null) => ({
  id, name: `Match ${id}`, tee_time: H8, sort_order: 0, ronda_libre_id: null, anotador_user_id: anotador,
  players: ids.map((player_id) => ({ id: `gp-${player_id}`, player_id, playerName: `J ${player_id}` })),
})
const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, user_id: `u-${id}`, status: 'approved' })) as never
const fetchGroups = vi.fn(async () => {})
const montar = (activo = true) =>
  renderHook(() => useAnotadorDeGrupos({ groups: [grupo('1', ['a', 'b']), grupo('2', ['c', 'd'])], players, organizerId: 'org', activo, fetchGroups }))

beforeEach(() => { setGroupsAnotador.mockClear(); fetchGroups.mockClear(); showError.mockClear() })

describe('useAnotadorDeGrupos', () => {
  it('con el torneo iniciado ya no se elige acá', () => {
    expect(montar(false).result.current).toBeNull()
  })

  it('elegir guarda en el grupo y en el otro de su salida sin anotador, y relee', async () => {
    const h = montar()
    await act(async () => { await h.result.current!.elegir('1', 'u-a') })
    expect(setGroupsAnotador).toHaveBeenCalledWith(expect.anything(), ['1', '2'], 'u-a')
    expect(fetchGroups).toHaveBeenCalledTimes(1)
    expect(h.result.current!.nombres.get('u-c')).toBe('J c')
  })

  it('si no se guardó avisa y relee igual (el select muestra lo que quedó en la base)', async () => {
    setGroupsAnotador.mockRejectedValueOnce(new Error('No se guardó el anotador.'))
    const h = montar()
    await act(async () => { await h.result.current!.elegir('1', 'u-a') })
    expect(showError).toHaveBeenCalledTimes(1)
    expect(fetchGroups).toHaveBeenCalledTimes(1)
    expect(h.result.current!.guardando).toBeNull()
  })
})
