/**
 * «Gana el hoyo» de punta a punta (vuelta 3 Fable, P0): lo que VIAJA a la RPC, no solo el estado local. La RPC mergea
 * `scores || delta`: deshacer o cambiar de ganador tiene que mandar el borrado del CONCEDE (`QUITAR_CONCESION`), si no
 * el servidor lo conserva y vuelve al recargar o en el tablero.
 */
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useEstadoConRef } from '@/hooks/useEstadoConRef'
import { useGrupoScoreSave } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useGrupoScoreSave'
import { useHoyoDado } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useHoyoDado'
import { leerPendientes, loadGroupScores } from '@/lib/ronda/score-storage'
import { CONCEDE, QUITAR_CONCESION, type MatchResult } from '@/golf/formats/match-play'
import { combinarCapasDeTarjeta } from '@/golf/formats/skins/fuera-del-hoyo'

const saveRondaLibreScores = vi.fn(async (..._a: unknown[]) => ({ error: null as unknown }))
vi.mock('@/lib/data/ronda-libre-scores', () => ({
  saveRondaLibreScores: (...a: unknown[]) => saveRondaLibreScores(...a),
  saveRondaEquiposScores: vi.fn(async () => ({ error: null })),
  ERRCODE_SIN_RESPUESTA: 'SIN_RESPUESTA',
}))
const { cliente } = vi.hoisted(() => ({
  cliente: {
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { estado: 'en_curso' }, error: null }) }) }) }),
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) },
  },
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => cliente }))
vi.mock('@/hooks/useToast', () => ({ addToast: vi.fn() }))
vi.mock('@/lib/ronda/helpers', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ronda/helpers')>()), haptic: vi.fn() }))

const COD = 'MATCH2'
const ronda = {
  id: 'r1', codigo: COD, course_name: 'X', course_id: null, tees: 'azul', holes: 9, fecha: '2026-12-10', estado: 'en_curso',
  modo_juego: 'neto', formato_juego: 'match_play', hoyo_inicio: 1,
  ronda_libre_jugadores: [
    { id: 'a', nombre: 'Ana', user_id: null, scores: {} },
    { id: 'b', nombre: 'Beto', user_id: null, scores: {} },
  ],
} as never
const PAR = { 1: 4, 2: 4, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4, 9: 5 }
const J = [{ id: 'a' }, { id: 'b' }]
const MATCH = { holes: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(numero => ({ numero, afterMatchEnd: false })) } as unknown as MatchResult

function montar(inicial: Record<string, Record<number, number>> = { a: {}, b: {} }) {
  return renderHook(() => {
    const [scores, setScores, scoresRef] = useEstadoConRef(inicial)
    const save = useGrupoScoreSave({ ronda, codigo: COD, currentHole: 7, setScores, scoresRef, parMap: PAR })
    const de = useHoyoDado({
      codigo: COD, matchResult: MATCH, currentHole: 7, jugadores: J, scoresRef, setScores,
      setHasUnsaved: save.setHasUnsaved, enviar: save.saveAllScores, congelada: false, marcarInteraccion: () => {},
    })
    return { scores, de }
  })
}

/** Lo último que viajó a la RPC para cada tarjeta, hoyo 7. */
function hoyo7Enviado(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [, input] of saveRondaLibreScores.mock.calls as [unknown, { jugadorId: string; delta: Record<string, unknown> }][]) {
    if ('7' in input.delta || 7 in input.delta) out[input.jugadorId] = input.delta[7]
  }
  return out
}
const tocar = async (r: ReturnType<typeof montar>['result'], id: string) => {
  await act(async () => { r.current.de(id)?.onTocar() })
  await act(async () => { await vi.advanceTimersByTimeAsync(600) })
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  saveRondaLibreScores.mockReset()
  saveRondaLibreScores.mockResolvedValue({ error: null })
})
afterEach(() => vi.useRealTimers())

describe('«Gana el hoyo»: lo que viaja al servidor', () => {
  it('dar el hoyo a A: viaja el CONCEDE de B', async () => {
    const { result } = montar()
    await tocar(result, 'a')
    expect(hoyo7Enviado()).toEqual({ b: CONCEDE })
    expect(leerPendientes(COD)).toEqual({})
  })

  it('cambio de ganador: viaja CONCEDE para A y el BORRADO para B (el merge solo no lo quitaría)', async () => {
    const { result } = montar()
    await tocar(result, 'a')
    saveRondaLibreScores.mockClear()
    await tocar(result, 'b')
    expect(hoyo7Enviado()).toEqual({ a: CONCEDE, b: QUITAR_CONCESION })
    expect(result.current.scores.b[7]).toBeUndefined()
    expect(result.current.de('b')?.estado).toBe('gano')
    expect(leerPendientes(COD)).toEqual({})
  })

  it('deshacer sin red: el borrado queda en la cola, sobrevive a recargar y sube al volver la señal', async () => {
    const { result, unmount } = montar()
    await tocar(result, 'a') // servidor: b[7] = CONCEDE
    saveRondaLibreScores.mockClear()
    saveRondaLibreScores.mockResolvedValue({ error: { code: 'SIN_RESPUESTA' } })
    await act(async () => { result.current.de('a')?.onTocar() })
    await act(async () => { await vi.advanceTimersByTimeAsync(500 + 400 + 800) })
    expect(result.current.scores.b[7]).toBeUndefined()
    expect(leerPendientes(COD)).toEqual({ b: { 7: QUITAR_CONCESION } })
    unmount()

    // Recarga: la base todavía tiene el CONCEDE; la copia local ya no. Lo pendiente gana (pintarPrimeraVez).
    const capaDb = { 7: CONCEDE }
    const { golpes } = combinarCapasDeTarjeta([loadGroupScores(COD).b, capaDb, undefined, leerPendientes(COD).b])
    expect(golpes[7]).toBeUndefined()

    // Vuelve la señal: el borrado sube y la cola queda vacía.
    saveRondaLibreScores.mockResolvedValue({ error: null })
    const vuelta = montar({ a: {}, b: golpes })
    await act(async () => { await vuelta.result.current.de('a') /* monta */ })
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000 + 1_300) })
    expect(saveRondaLibreScores).toHaveBeenCalledWith(cliente, expect.objectContaining({ jugadorId: 'b', delta: expect.objectContaining({ 7: QUITAR_CONCESION }) }))
  })
})

describe('anti-toque: «Gana el hoyo» sobre golpes ya anotados del rival', () => {
  it('pide 2º toque; con él, viaja el CONCEDE; deshacer devuelve los golpes (no deja vacío)', async () => {
    const { result } = montar({ a: {}, b: { 7: 5 } })
    await act(async () => { result.current.de('a')?.onTocar() })
    expect(result.current.scores.b[7]).toBe(5)
    expect(result.current.de('a')?.porConfirmar).toBe(true)
    // Fable v3 #953: mientras falta el 2º toque se resaltan los golpes del rival (los que se reemplazarían).
    expect(result.current.de('b')?.golpesPorReemplazar).toBe(true)
    expect(result.current.de('a')?.golpesPorReemplazar).toBe(false)
    expect(saveRondaLibreScores).not.toHaveBeenCalled()
    await tocar(result, 'a')
    expect(result.current.de('b')?.golpesPorReemplazar).toBe(false)
    expect(result.current.scores.b[7]).toBe(CONCEDE)
    expect(hoyo7Enviado()).toEqual({ b: CONCEDE })
    saveRondaLibreScores.mockClear()
    await tocar(result, 'a') // deshacer
    expect(result.current.scores.b[7]).toBe(5)
    expect(hoyo7Enviado()).toEqual({ b: 5 })
  })

  it('el 2º toque fuera de plazo (2 s) vuelve a pedir confirmar', async () => {
    const { result } = montar({ a: {}, b: { 7: 5 } })
    await act(async () => { result.current.de('a')?.onTocar() })
    await act(async () => { await vi.advanceTimersByTimeAsync(2_100) })
    await act(async () => { result.current.de('a')?.onTocar() })
    expect(result.current.scores.b[7]).toBe(5)
    expect(result.current.de('a')?.porConfirmar).toBe(true)
  })

  it('hoyo vacío: un solo toque (sin pedir confirmar)', async () => {
    const { result } = montar()
    await tocar(result, 'a')
    expect(result.current.scores.b[7]).toBe(CONCEDE)
  })
})
