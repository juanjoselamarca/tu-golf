// Los puntos Stableford que MUESTRA el scorer del organizador salen de la tabla del torneo
// (`tablaStablefordDelTorneo`), la misma con que el servidor firma `hole_scores.points`.

import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useScoreEntry } from './useScoreEntry'
import type { ScoringPlayer, ScoringTournament } from '@/lib/data/tournaments/scoring'
import type { CourseHole } from '@/golf/leaderboard/types'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/tournaments/scoring', () => ({ fetchRoundHoleScores: vi.fn(async () => []) }))
const toast = { showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn() }
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))

const PROPIA = { albatross_or_better: 10, eagle: 8, birdie: 6, par: 2, bogey: 0, double_or_worse: -1 }
const HOYOS = [{ numero: 1, par: 4, stroke_index: 1 }] as CourseHole[]
const VACIO: never[] = []
const PLAYERS: ScoringPlayer[] = []
const sinRonda = () => undefined

function puntos(tournament: Partial<ScoringTournament>, gross: number) {
  const { result } = renderHook(() => useScoreEntry({
    tournament: { id: 't1', ...tournament } as ScoringTournament, players: PLAYERS, courseHoles: HOYOS,
    courseTees: VACIO, holeCount: 18, getActiveRound: sinRonda, applyRoundTotals: vi.fn(), reloadRoster: vi.fn(async () => {}),
  }))
  return result.current.stablefordPtsAt(1, gross)
}

describe('useScoreEntry — puntos Stableford del torneo', () => {
  const stableford = { formato_juego: 'stableford', modo_juego: 'gross' } as Partial<ScoringTournament>

  it('con puntos propios: birdie 6, par 2, doble −1', () => {
    const t = { ...stableford, stableford_points: PROPIA }
    expect(puntos(t, 3)).toBe(6)
    expect(puntos(t, 4)).toBe(2)
    expect(puntos(t, 6)).toBe(-1)
  })

  it('sin la columna (base sin migrar) o en null: la oficial, igual que hoy', () => {
    expect(puntos(stableford, 3)).toBe(3)
    expect(puntos({ ...stableford, stableford_points: null }, 4)).toBe(2)
  })
})
