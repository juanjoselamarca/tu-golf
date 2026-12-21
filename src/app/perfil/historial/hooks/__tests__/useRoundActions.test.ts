/**
 * useRoundActions — endurecimiento contra falla silenciosa.
 * Cubre: detección de no-op (0 filas), error real, revert optimista, borrado masivo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useRoundActions } from '../useRoundActions'
import type { HistoricalRound } from '../../lib/types'

let selectResult: { data: unknown; error: unknown } = { data: [{ id: 'r1' }], error: null }
/** Lo que responde la base al preguntar si la ronda sigue ahí (`existeRonda`). */
let existeResult: { data: unknown; error: unknown } = { data: { id: 'r1' }, error: null }
/** Usuario de la sesión del navegador (puede no ser el dueño de la lista: otra pestaña cambió de cuenta). */
let usuarioDeLaSesion = 'u1'
const rpcSpy = vi.fn(() => Promise.resolve({ data: 5.1, error: null }))

vi.mock('@/lib/supabase', () => ({
  createClient: () => {
    const b: Record<string, unknown> = {}
    b.from = () => b
    b.delete = () => b
    b.update = () => b
    b.eq = () => b
    // Tras delete/update, `.select('id')` cierra la mutación; leído suelto, sigue `.eq().maybeSingle()`.
    b.select = () => Object.assign(Promise.resolve(selectResult), {
      eq: () => ({ maybeSingle: () => Promise.resolve(existeResult) }),
    })
    b.rpc = rpcSpy
    b.auth = { getSession: () => Promise.resolve({ data: { session: { user: { id: usuarioDeLaSesion } } } }) }
    return b
  },
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

const round = { id: 'r1', excluded_from_handicap: false } as HistoricalRound

beforeEach(() => {
  selectResult = { data: [{ id: 'r1' }], error: null }
  existeResult = { data: { id: 'r1' }, error: null }
  usuarioDeLaSesion = 'u1'
  rpcSpy.mockClear()
})

describe('useRoundActions — falla silenciosa', () => {
  it('deleteRound: 1 fila → ok, saca de estado, recalcula índice', async () => {
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.deleteRound('r1') })
    expect(res).toEqual({ ok: true, index: 5.1 })
    expect(setRounds).toHaveBeenCalledTimes(1)
    expect(rpcSpy).toHaveBeenCalledTimes(1)
  })

  it('deleteRound: avisa el cambio (refresca la página del server) para que volver atrás no muestre la lista vieja', async () => {
    const alCambiar = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds: vi.fn(), alCambiar }))
    await act(async () => { await result.current.deleteRound('r1') })
    expect(alCambiar).toHaveBeenCalledTimes(1)
  })

  it('deleteRound: 0 filas porque ya no estaba (lista vieja en pantalla) → se saca, recalcula y cuenta como borrada', async () => {
    selectResult = { data: [], error: null }
    existeResult = { data: null, error: null }
    const setRounds = vi.fn()
    const alCambiar = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds, alCambiar }))
    let res
    await act(async () => { res = await result.current.deleteRound('r1') })
    expect(res).toEqual({ ok: true, index: 5.1 })
    expect(setRounds).toHaveBeenCalledTimes(1)
    expect(alCambiar).toHaveBeenCalledTimes(1)
    expect(rpcSpy).toHaveBeenCalledTimes(1)
  })

  it('deleteRound: 0 filas con la sesión de OTRA cuenta (cambió en otra pestaña) → noop, no la saca aunque no la vea', async () => {
    selectResult = { data: [], error: null }
    existeResult = { data: null, error: null }
    usuarioDeLaSesion = 'u2'
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.deleteRound('r1') })
    expect(res).toEqual({ ok: false, reason: 'noop' })
    expect(setRounds).not.toHaveBeenCalled()
    expect(rpcSpy).not.toHaveBeenCalled()
  })

  it('deleteRound: 0 filas y no se pudo saber si sigue → noop, no la saca', async () => {
    selectResult = { data: [], error: null }
    existeResult = { data: null, error: { message: 'red' } }
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.deleteRound('r1') })
    expect(res).toEqual({ ok: false, reason: 'noop' })
    expect(setRounds).not.toHaveBeenCalled()
  })

  it('deleteRound: 0 filas y la ronda SIGUE (RLS la frenó) → noop, NO toca la UI ni recalcula', async () => {
    selectResult = { data: [], error: null }
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.deleteRound('r1') })
    expect(res).toEqual({ ok: false, reason: 'noop' })
    expect(setRounds).not.toHaveBeenCalled()
    expect(rpcSpy).not.toHaveBeenCalled()
  })

  it('deleteRound: error de query → ok:false reason:error', async () => {
    selectResult = { data: null, error: { message: 'boom' } }
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.deleteRound('r1') })
    expect(res).toEqual({ ok: false, reason: 'error' })
    expect(setRounds).not.toHaveBeenCalled()
  })

  it('toggleExcluded: 0 filas → revert del update optimista', async () => {
    selectResult = { data: [], error: null }
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.toggleExcluded(round) })
    expect(res).toEqual({ ok: false, reason: 'noop' })
    // optimista + revert = 2 llamadas
    expect(setRounds).toHaveBeenCalledTimes(2)
  })

  it('toggleExcluded: 1 fila → ok, sin revert, recalcula', async () => {
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.toggleExcluded(round) })
    expect(res).toEqual({ ok: true, index: 5.1 })
    expect(setRounds).toHaveBeenCalledTimes(1)
    expect(rpcSpy).toHaveBeenCalledTimes(1)
  })

  it('deleteAllRounds: cuenta filas borradas y vacía el estado', async () => {
    selectResult = { data: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], error: null }
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.deleteAllRounds() })
    expect(res).toEqual({ ok: true, deletedCount: 3, index: 5.1 })
    expect(setRounds).toHaveBeenCalledWith([])
    expect(rpcSpy).toHaveBeenCalledTimes(1)
  })

  it('deleteAllRounds: 0 filas (RLS filtró) → noop, no vacía el estado', async () => {
    selectResult = { data: [], error: null }
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: 'u1', setRounds }))
    let res
    await act(async () => { res = await result.current.deleteAllRounds() })
    expect(res).toEqual({ ok: false, reason: 'noop', deletedCount: 0 })
    expect(setRounds).not.toHaveBeenCalled()
    expect(rpcSpy).not.toHaveBeenCalled()
  })

  it('deleteAllRounds: sin userId → no borra nada', async () => {
    const setRounds = vi.fn()
    const { result } = renderHook(() => useRoundActions({ userId: null, setRounds }))
    let res
    await act(async () => { res = await result.current.deleteAllRounds() })
    expect(res).toEqual({ ok: false, reason: 'error', deletedCount: 0 })
    expect(setRounds).not.toHaveBeenCalled()
  })
})
