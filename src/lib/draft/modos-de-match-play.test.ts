// Con las llaves apagadas (`LLAVES_DE_MATCH_PLAY_VISIBLES`), todo Match Play es uno contra uno en el borrador, la
// vista previa y lo que propone el asistente: lo mismo que el paso 3 marca y el en vivo juega.
import { describe, it, expect } from 'vitest'
import { LLAVES_DE_MATCH_PLAY_VISIBLES, MODO_DE_MATCH_PLAY_POR_DEFECTO, modoDeMatchPlayEfectivo } from './modos-de-match-play'
import { normalizeAiConfigPartial } from './normalize-ai-partial'
import { simulate } from './simulators'
import { createInitialConfig } from './initial-config'
import type { TournamentConfig } from './types'

describe('modos de Match Play con las llaves apagadas', () => {
  it('apagadas, y el modo de partida es uno contra uno', () => {
    expect(LLAVES_DE_MATCH_PLAY_VISIBLES).toBe(false)
    expect(MODO_DE_MATCH_PLAY_POR_DEFECTO).toBe('one_vs_one')
    for (const m of ['single_elimination', 'round_robin', 'one_vs_one', null, undefined] as const) {
      expect(modoDeMatchPlayEfectivo(m)).toBe('one_vs_one')
    }
  })
  it('el asistente no deja llaves: «eliminacion» y «round_robin» quedan en uno contra uno', () => {
    for (const pedido of ['eliminacion', 'single_elimination', 'round_robin', 'todos_contra_todos', 'uno_contra_uno']) {
      const out = normalizeAiConfigPartial({ match_play_config: { bracket_mode: pedido } }) as { match_play_config: { bracket_mode: string } }
      expect(out.match_play_config.bracket_mode).toBe('one_vs_one')
    }
  })
  it('la vista previa de un borrador viejo con llaves simula uno contra uno (no «Eliminación directa»)', () => {
    const config = { ...createInitialConfig(), format: 'match_play', match_play_config: { bracket_mode: 'single_elimination', extra_holes_on_tie: true } } as TournamentConfig
    const r = simulate(config, 1) as { kind?: string; bracket_mode?: string }
    expect(r.kind).toBe('match_play_1v1')
  })
})
