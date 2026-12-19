// src/lib/draft/simulators/individual-stableford.ts
//
// Simulador para Stableford individual. Genera scores stroke realistas y
// luego los convierte a puntos según `stableford_config.points_table`.
// Sin tabla, la oficial (Regla 21.1): albatros o mejor 5, eagle 4, birdie 3, par 2, bogey 1, doble o peor 0.
// Asume par=4 por hoyo (consistente con stroke simulator).
import { TABLA_STABLEFORD_OFICIAL, puntosDeLaTabla } from '@/golf/core/stableford-score'
import type { TournamentConfig } from '../types'
import {
  DEMO_NAMES,
  type SimulatedStablefordPlayer,
  type SimulatedStablefordResult,
  getCategoryIdForIndex,
  getHoleCount,
  makeRng,
  randomStrokeScore,
} from './_shared'

export interface StablefordPointsTable {
  albatross_or_better: number
  eagle: number
  birdie: number
  par: number
  bogey: number
  double_or_worse: number
}

const DEFAULT_POINTS_TABLE: StablefordPointsTable = TABLA_STABLEFORD_OFICIAL

export function scoreToStablefordPoints(
  score: number,
  par: number,
  table: StablefordPointsTable,
): number {
  // La misma traducción resultado → puntos que el motor (fuente única).
  return puntosDeLaTabla(score - par, table)
}

export function simulateIndividualStableford(
  config: TournamentConfig,
  seed?: number,
): SimulatedStablefordResult {
  const rng = makeRng(seed)
  const holeCount = getHoleCount(config)
  const table = config.stableford_config?.points_table ?? DEFAULT_POINTS_TABLE
  const par = 4

  const players: SimulatedStablefordPlayer[] = DEMO_NAMES.slice(0, 6).map((name, i) => {
    const scores = Array.from({ length: holeCount }, () => randomStrokeScore(rng, par))
    const points = scores.map((s) => scoreToStablefordPoints(s, par, table))
    const total_points = points.reduce((a, b) => a + b, 0)
    return {
      name,
      category_id: getCategoryIdForIndex(config, i),
      handicap_index: Math.round((5 + i * 3) * 10) / 10,
      scores,
      points,
      total_points,
    }
  })

  return {
    kind: 'stableford',
    players,
    format: 'stableford',
    hole_count: holeCount,
  }
}
