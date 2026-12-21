// Con las llaves encendidas (el flag se simula): solo match play con llave escribe `bracket_mode`; uno contra uno
// sigue en NULL (la columna no se nombra) y un formato que no es match play nunca la lleva.
import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/draft/modos-de-match-play', async (orig) => ({
  ...(await orig<typeof import('@/lib/draft/modos-de-match-play')>()),
  modoDeMatchPlayEfectivo: (modo: string | null | undefined) => modo ?? 'one_vs_one',
}))
import { mapTournamentForInsert } from './createTournament'
import type { TournamentConfig } from '@/lib/draft/types'

const META = { organizerId: 'org', slug: 's', code: 'ABC123' }
const base = {
  schema_version: 1, name: 'T', date_start: '2026-07-01', cover_image_url: null, format: 'match_play', modo: 'neto',
  use_handicap: true, categories: [], prizes: [], registration: {},
  rounds: [{ round_number: 1, date: '2026-07-01', course_id: null, course_name: 'C', hole_count: 18, tee_assignment_mode: 'per_player' }],
} as unknown as TournamentConfig
const mp = (bracket_mode?: string, format = 'match_play') =>
  ({ ...base, format, ...(bracket_mode ? { match_play_config: { bracket_mode } } : {}) }) as unknown as TournamentConfig

describe('bracket_mode con las llaves encendidas', () => {
  it('match play con llave: single_elimination', () => {
    expect(mapTournamentForInsert(mp('single_elimination'), META).bracket_mode).toBe('single_elimination')
  })

  it('uno contra uno, sin config o todos contra todos: la columna no se nombra', () => {
    for (const c of [mp('one_vs_one'), mp(), mp('round_robin')]) expect(mapTournamentForInsert(c, META)).not.toHaveProperty('bracket_mode')
  })

  it('otro formato con un match_play_config que quedó en el borrador: no la nombra', () => {
    expect(mapTournamentForInsert(mp('single_elimination', 'stroke_play'), META)).not.toHaveProperty('bracket_mode')
  })
})
