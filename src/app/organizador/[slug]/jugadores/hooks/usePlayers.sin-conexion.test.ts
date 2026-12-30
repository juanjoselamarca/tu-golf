// @vitest-environment jsdom
/** Regresión: con la señal cortada, inscribir o descalificar soltaba el botón sin avisar nada. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn(), showWarning: vi.fn(), showSuccess: vi.fn() }))
const listar = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/hooks/useConfirmModal', () => ({
  useConfirmModal: () => ({ confirm: async () => true, pedirTexto: async () => '', modalProps: {} }),
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/tournaments/players', () => ({ deletePlayer: vi.fn(), listInscritosDelPanel: listar }))
vi.mock('@/lib/data/tournaments/groups', () => ({ esErrorGruposFijos: () => false }))

import { usePlayers } from './usePlayers'

beforeEach(() => {
  vi.clearAllMocks()
  // Al montar no hay nadie; el servidor sí alcanzó a inscribir aunque la respuesta se perdió.
  listar.mockReset().mockResolvedValueOnce([]).mockResolvedValue([{ id: 'p9' }])
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
})
const montar = () => renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: [] })).result

describe('usePlayers · sin conexión', () => {
  it('jugador con cuenta: avisa, conserva el formulario y suelta el botón', async () => {
    const hook = montar()
    const alInscribir = vi.fn()
    await act(() => hook.current.inscribirPlayer({ id: 'u1', name: 'Cata' } as never, null, '', alInscribir))
    expect(toast.showError).toHaveBeenCalledWith('Sin conexión', 'Revisa si Cata ya aparece inscrito antes de reintentar.')
    expect(alInscribir).not.toHaveBeenCalled()
    expect(hook.current.players).toEqual([{ id: 'p9' }])
    expect(hook.current.loading).toBe(false)
  })

  it('invitado: avisa y conserva el formulario', async () => {
    const hook = montar()
    const alInscribir = vi.fn()
    await act(() => hook.current.inscribirGuest('Ana', 12, null, '', alInscribir))
    expect(toast.showError).toHaveBeenCalledWith('Sin conexión', 'Revisa si Ana ya aparece inscrito antes de reintentar.')
    expect(alInscribir).not.toHaveBeenCalled()
    expect(hook.current.players).toEqual([{ id: 'p9' }])
  })

  it.each([
    ['retirar (WD)', true, 'Revisa el estado de este jugador antes de reintentar.'],
    ['eliminar la inscripción', false, 'Revisa si este jugador sigue inscrito antes de reintentar.'],
  ])('%s: avisa, relee la lista y devuelve false', async (_n, enJuego, aviso) => {
    const hook = montar()
    let hecho: boolean | undefined
    await act(async () => { hecho = await hook.current.withdrawPlayer('p1', enJuego) })
    expect(hecho).toBe(false)
    expect(toast.showError).toHaveBeenCalledWith('Sin conexión', aviso)
    expect(listar).toHaveBeenCalledTimes(2)
  })

  it('descalificar: avisa y no dice que quedó hecho', async () => {
    const hook = montar()
    await act(() => hook.current.disqualifyPlayer('p1'))
    expect(toast.showError).toHaveBeenCalledWith('Sin conexión', 'Revisa el estado de este jugador antes de reintentar.')
    expect(listar).toHaveBeenCalledTimes(2)
    expect(toast.showSuccess).not.toHaveBeenCalled()
  })
})
