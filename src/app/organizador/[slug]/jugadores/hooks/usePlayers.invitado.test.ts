// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn(), showWarning: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/hooks/useConfirmModal', () => ({ useConfirmModal: () => ({ confirm: vi.fn(), modalProps: {} }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/tournaments/players', () => ({ deletePlayer: vi.fn(), listInscritosDelPanel: vi.fn(async () => []) }))
vi.mock('@/lib/data/tournaments/groups', () => ({ esErrorGruposFijos: () => false }))

import { usePlayers } from './usePlayers'

const fetchMock = vi.fn()
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('fetch', fetchMock) })

async function inscribir(teeId: string | null, respuesta: object, ok = true) {
  fetchMock.mockResolvedValueOnce({ ok, json: async () => respuesta })
  const onInscribed = vi.fn()
  const { result } = renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: [] }))
  await act(() => result.current.inscribirGuest('Ana', 12, teeId, '', onInscribed))
  return { onInscribed, cuerpo: JSON.parse(fetchMock.mock.calls[0][1].body) }
}

describe('usePlayers.inscribirGuest · tee', () => {
  it('manda el tee tocado; sin tocar no manda nada', async () => {
    expect((await inscribir('t-azul', { ok: true })).cuerpo.teeId).toBe('t-azul')
    expect(toast.showSuccess).toHaveBeenCalledOnce()
    fetchMock.mockClear()
    expect((await inscribir(null, { ok: true })).cuerpo).not.toHaveProperty('teeId')
  })

  it('inscrito sin su tee: limpia el formulario (no se repite el alta) y avisa', async () => {
    const { onInscribed } = await inscribir('t-azul', { ok: true, teeSinGuardar: true })
    expect(onInscribed).toHaveBeenCalledOnce()
    expect(toast.showWarning).toHaveBeenCalledWith('Invitado inscrito sin su tee', expect.stringContaining('Ana quedó inscrito'), { duration: 12_000 })
    expect(toast.showSuccess).not.toHaveBeenCalled()
  })

  it('tee ajeno: muestra el mensaje del servidor y conserva el formulario', async () => {
    const { onInscribed } = await inscribir('x', { error: 'invalid_tee', message: 'Ese tee no es de la cancha del torneo. Elige otro.' }, false)
    expect(onInscribed).not.toHaveBeenCalled()
    expect(toast.showError).toHaveBeenCalledWith('Error al inscribir', 'Ese tee no es de la cancha del torneo. Elige otro.')
  })
})

// LB Open: el jugador CON cuenta también lleva su tee (antes quedaba «Elegir tee»).
describe('usePlayers.inscribirPlayer · tee', () => {
  async function inscribirConCuenta(teeId: string | null, respuesta: object) {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => respuesta })
    const { result } = renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: [] }))
    await act(() => result.current.inscribirPlayer({ id: 'u1', name: 'Cata' } as never, teeId, '', vi.fn()))
    return JSON.parse(fetchMock.mock.calls[0][1].body)
  }

  it('manda el tee tocado; sin tocar no manda nada', async () => {
    expect(await inscribirConCuenta('t-rojo-d', { ok: true })).toMatchObject({ mode: 'registered', userId: 'u1', teeId: 't-rojo-d' })
    fetchMock.mockClear()
    expect(await inscribirConCuenta(null, { ok: true })).not.toHaveProperty('teeId')
  })

  it('inscrito sin su tee: avisa', async () => {
    await inscribirConCuenta('t-rojo-d', { ok: true, teeSinGuardar: true })
    expect(toast.showWarning).toHaveBeenCalledWith('Jugador inscrito sin su tee', expect.stringContaining('Cata quedó inscrito'), { duration: 12_000 })
    expect(toast.showSuccess).not.toHaveBeenCalled()
  })
})

describe('usePlayers.inscribirBatch · equipo', () => {
  it('cada línea va a su equipo; la que no lo trae, al elegido', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    const { result } = renderHook(() => usePlayers({ tournament: { id: 'T', slug: 's' } as never, categories: [], initialPlayers: [] }))
    await act(async () => { await result.current.inscribirBatch([{ name: 'Ana', hcp: 1, categoriaId: 'sr' }, { name: 'Luis', hcp: 2 }], 'jr') })
    const altas = fetchMock.mock.calls.map(([, o]) => JSON.parse(o.body))
    expect(altas.map((a) => [a.guestName, a.categoryId])).toEqual([['Ana', 'sr'], ['Luis', 'jr']])
  })
})
