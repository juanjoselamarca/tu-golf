import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useHoyoDado } from './useHoyoDado'
import { useEstadoConRef } from '@/hooks/useEstadoConRef'
import { CONCEDE, type MatchResult } from '@/golf/formats/match-play'
import { loadGroupScores } from '@/lib/ronda/score-storage'

const J = [{ id: 'a' }, { id: 'b' }]
const match = (decididoEn: number | null) =>
  ({ holes: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(numero => ({ numero, afterMatchEnd: decididoEn != null && numero > decididoEn })) } as unknown as MatchResult)

function montar(over: { matchResult?: MatchResult | null; currentHole?: number; congelada?: boolean } = {}) {
  const enviar = vi.fn(async () => {})
  const setHasUnsaved = vi.fn()
  const r = renderHook(() => {
    const [, setScores, scoresRef] = useEstadoConRef<Record<string, Record<number, number>>>({ a: { 6: 4 }, b: { 6: 5 } })
    const de = useHoyoDado({
      codigo: 'LB1', matchResult: over.matchResult === undefined ? match(null) : over.matchResult, currentHole: over.currentHole ?? 7,
      jugadores: J, scoresRef, setScores, setHasUnsaved, enviar, congelada: over.congelada ?? false, marcarInteraccion: vi.fn(),
    })
    return { de, scoresRef }
  })
  return { ...r, enviar, setHasUnsaved }
}

beforeEach(() => localStorage.clear())

describe('useHoyoDado (Regla 3.2b en el scorer de grupo)', () => {
  it('tocar «Gana el hoyo» de A: B queda con CONCEDE, se guarda local y se envía; tocar otra vez deshace', () => {
    const { result, enviar, setHasUnsaved } = montar()
    expect(result.current.de('a')?.estado).toBe('libre')
    act(() => result.current.de('a')?.onTocar())
    expect(result.current.scoresRef.current.b[7]).toBe(CONCEDE)
    expect(result.current.de('a')?.estado).toBe('gano')
    expect(result.current.de('b')?.estado).toBe('perdio')
    expect(loadGroupScores('LB1').b[7]).toBe(CONCEDE)
    expect(enviar).toHaveBeenCalledTimes(1)
    expect(setHasUnsaved).toHaveBeenCalledWith(true)
    act(() => result.current.de('a')?.onTocar())
    expect(result.current.scoresRef.current.b[7]).toBeUndefined()
    expect(result.current.de('a')?.estado).toBe('libre')
  })
  it('match decidido (3&2 en el 7): en el 8 no hay chip', () => {
    const { result } = montar({ matchResult: match(7), currentHole: 8 })
    expect(result.current.de('a')).toBeUndefined()
  })
  it('sin match (no match play o no son 2): no hay chip', () => {
    const { result } = montar({ matchResult: null })
    expect(result.current.de('a')).toBeUndefined()
  })
  it('tarjeta congelada: tocar no cambia nada', () => {
    const { result, enviar } = montar({ congelada: true })
    act(() => result.current.de('a')?.onTocar())
    expect(result.current.scoresRef.current.b[7]).toBeUndefined()
    expect(enviar).not.toHaveBeenCalled()
  })
})
