// src/lib/draft/simulators/index.ts
//
// Factory polimórfico: dado un `TournamentConfig`, devuelve la simulación
// correspondiente al formato.
//
// Cobertura: 6 simuladores.
// - stroke_play   → simulateIndividualStroke
// - stableford    → simulateIndividualStableford
// - best_ball     → simulateTeamBestBall
// - scramble      → simulateTeamScramble
// - foursome      → simulateTeamFoursome
// - match_play    → simulateMatchPlay1v1 (también con llave: el simulador de
//                   llaves con resultados al azar se borró en el PR 5a de las
//                   llaves; el ejemplo de una llave es `llaveDeEjemplo`).
//
// Si el seed se pasa, todos los simuladores son determinísticos (útil para
// tests). Sin seed, usan Math.random.
import type { TournamentConfig } from '../types'
import { simulateIndividualStroke } from './individual-stroke'
import { simulateIndividualStableford } from './individual-stableford'
import { simulateTeamBestBall } from './team-best-ball'
import { simulateTeamScramble } from './team-scramble'
import { simulateTeamFoursome } from './team-foursome'
import { simulateMatchPlay1v1 } from './match-play-1v1'
import type { AnySimulationResult } from './_shared'

export type { AnySimulationResult } from './_shared'
export {
  simulateIndividualStroke,
  simulateIndividualStableford,
  simulateTeamBestBall,
  simulateTeamScramble,
  simulateTeamFoursome,
  simulateMatchPlay1v1,
}

export function simulate(config: TournamentConfig, seed?: number): AnySimulationResult {
  switch (config.format) {
    case 'stroke_play':
      return simulateIndividualStroke(config, seed)
    case 'stableford':
      return simulateIndividualStableford(config, seed)
    case 'best_ball':
      return simulateTeamBestBall(config, seed)
    case 'scramble':
      return simulateTeamScramble(config, seed)
    case 'foursome':
      return simulateTeamFoursome(config, seed)
    case 'match_play':
      return simulateMatchPlay1v1(config, seed)
    default: {
      const _exhaustive: never = config.format
      throw new Error(`Formato desconocido: ${_exhaustive as string}`)
    }
  }
}
