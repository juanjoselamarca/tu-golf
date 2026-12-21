import { describe, it, expect } from 'vitest'
import { mapTournamentForInsert } from './createTournament'
import type { TeamConfig, TournamentConfig } from '@/lib/draft/types'

const META = { organizerId: 'org-uuid', slug: 'mi-torneo-abc', code: 'ABC123' }

function config(over: Partial<TournamentConfig> = {}): TournamentConfig {
  return {
    schema_version: 1,
    name: 'Mi Torneo',
    date_start: '2026-07-01',
    cover_image_url: null,
    format: 'stroke_play',
    modo: 'neto',
    use_handicap: true,
    categories: [],
    rounds: [
      {
        round_number: 1,
        date: '2026-07-01',
        course_id: 'course-uuid',
        hole_count: 18,
        tee_assignment_mode: 'per_category',
      },
    ],
    registration: { mode: 'open_with_code' },
    prizes: [],
    is_practice: false,
    pending_confirmations: [],
    ...over,
  }
}

const TEAM: TeamConfig = {
  size: 2,
  handicap: { modo: 'oficial' },
  formation_mode: 'manual',
}

describe('mapTournamentForInsert — persistencia de team_config (P0 FTUE 22-may)', () => {
  it('persiste team_config cuando el torneo es de equipos', () => {
    const row = mapTournamentForInsert(config({ format: 'scramble', team_config: TEAM }), META)
    expect(row.team_config).toEqual(TEAM)
    expect(row.format).toBe('scramble')
  })

  it('team_config = null para torneo individual (sin team_config)', () => {
    const row = mapTournamentForInsert(config({ format: 'stroke_play' }), META)
    expect(row.team_config).toBeNull()
  })

  it('preserva la forma completa del team_config (size + formación + personalizado)', () => {
    const custom: TeamConfig = {
      size: 4,
      handicap: { modo: 'personalizado', porcentajes: [40, 30, 20, 10] },
      min_drives_per_player: 3,
      formation_mode: 'by_handicap',
    }
    const row = mapTournamentForInsert(config({ format: 'scramble', team_config: custom }), META)
    expect(row.team_config).toEqual(custom)
  })
})

describe('mapTournamentForInsert — cupo máximo (P1 auditoría campeonato)', () => {
  it('persiste registration.max_players (antes se perdía al publicar)', () => {
    const row = mapTournamentForInsert(
      config({ registration: { mode: 'open_with_code', max_players: 24 } }),
      META,
    )
    expect(row.max_players).toBe(24)
  })

  it('max_players = null cuando el wizard no define cupo (sin tope)', () => {
    const row = mapTournamentForInsert(config(), META)
    expect(row.max_players).toBeNull()
  })
})

describe('mapTournamentForInsert — mapeo de campos base', () => {
  it('mapea meta (slug/code/organizer) y format dual (format + formato_juego)', () => {
    const row = mapTournamentForInsert(config({ format: 'stableford', modo: 'gross' }), META)
    expect(row.slug).toBe('mi-torneo-abc')
    expect(row.codigo).toBe('ABC123')
    expect(row.organizer_id).toBe('org-uuid')
    expect(row.format).toBe('stableford')
    expect(row.formato_juego).toBe('stableford')
    expect(row.modo_juego).toBe('gross')
    expect(row.status).toBe('draft')
  })

  it('deriva tees de la primera ronda: per_player → per_player', () => {
    const row = mapTournamentForInsert(
      config({ rounds: [{ ...config().rounds[0], tee_assignment_mode: 'per_player' }] }),
      META,
    )
    expect(row.tees).toBe('per_player')
    expect(row.hole_count).toBe(18)
    expect(row.course_id).toBe('course-uuid')
  })

  it('deriva tees: manual → manual', () => {
    const row = mapTournamentForInsert(
      config({ rounds: [{ ...config().rounds[0], tee_assignment_mode: 'manual' }] }),
      META,
    )
    expect(row.tees).toBe('manual')
  })

  it('deriva tees: per_category → mixed (default)', () => {
    const row = mapTournamentForInsert(
      config({ rounds: [{ ...config().rounds[0], tee_assignment_mode: 'per_category' }] }),
      META,
    )
    expect(row.tees).toBe('mixed')
  })

  it('afecta_estadisticas = false cuando is_practice = true', () => {
    expect(mapTournamentForInsert(config({ is_practice: true }), META).afecta_estadisticas).toBe(false)
    expect(mapTournamentForInsert(config({ is_practice: false }), META).afecta_estadisticas).toBe(true)
  })

  it('total_rounds refleja la cantidad de rondas', () => {
    const r0 = config().rounds[0]
    const row = mapTournamentForInsert(config({ rounds: [r0, { ...r0, round_number: 2 }] }), META)
    expect(row.total_rounds).toBe(2)
  })
})

describe('mapTournamentForInsert — handicap de juego (hcp_pct)', () => {
  it('stroke play neto al 85 % → 85', () => {
    expect(mapTournamentForInsert(config({ hcp_pct: 85 }), META).hcp_pct).toBe(85)
  })
  it('scramble al 85 % → 100 (el equipo tiene su propia asignación)', () => {
    const row = mapTournamentForInsert(config({ format: 'scramble', team_config: TEAM, hcp_pct: 85 }), META)
    expect(row.hcp_pct).toBe(100)
  })
  it('best ball neto al 85 % → 85 (cada jugador juega su bola con su handicap de juego)', () => {
    const row = mapTournamentForInsert(config({ format: 'best_ball', team_config: TEAM, hcp_pct: 85 }), META)
    expect(row.hcp_pct).toBe(85)
  })
  it('gross al 85 % → 100 (no reparte golpes)', () => {
    expect(mapTournamentForInsert(config({ modo: 'gross', hcp_pct: 85 }), META).hcp_pct).toBe(100)
  })
  it('borrador sin el campo o con un valor fuera de las opciones → 100', () => {
    expect(mapTournamentForInsert(config(), META).hcp_pct).toBe(100)
    expect(mapTournamentForInsert(config({ hcp_pct: 70 }), META).hcp_pct).toBe(100)
  })
  it('match play neto al 90 % → 90 (los golpes del match salen de la diferencia de handicaps de juego)', () => {
    expect(mapTournamentForInsert(config({ format: 'match_play', hcp_pct: 90 }), META).hcp_pct).toBe(90)
  })
})

describe('mapTournamentForInsert — hoyo de salida (Padre-Hijo LB Open por el 10)', () => {
  const ronda = (hole_count: 9 | 18, hoyo_inicio?: 1 | 10) => [
    { round_number: 1, date: '2026-12-10', course_id: 'course-uuid', hole_count, hoyo_inicio, tee_assignment_mode: 'per_player' as const },
  ]
  it('scramble de 9 por el 10 → hoyo_inicio 10', () => {
    const row = mapTournamentForInsert(config({ format: 'scramble', team_config: TEAM, rounds: ronda(9, 10) }), META)
    expect(row).toMatchObject({ hole_count: 9, hoyo_inicio: 10 })
  })
  it('sin el campo (borradores viejos) → 1', () => {
    expect(mapTournamentForInsert(config(), META).hoyo_inicio).toBe(1)
    expect(mapTournamentForInsert(config({ format: 'scramble', team_config: TEAM, rounds: ronda(9) }), META).hoyo_inicio).toBe(1)
  })
  it('un 10 que el motor no juega (18 hoyos o match play) se guarda como 1', () => {
    expect(mapTournamentForInsert(config({ format: 'scramble', team_config: TEAM, rounds: ronda(18, 10) }), META).hoyo_inicio).toBe(1)
    expect(mapTournamentForInsert(config({ format: 'match_play', rounds: ronda(9, 10) }), META).hoyo_inicio).toBe(1)
  })
})

describe('mapTournamentForInsert — puntos Stableford propios', () => {
  const PROPIA = { albatross_or_better: 10, eagle: 8, birdie: 6, par: 2, bogey: 0, double_or_worse: -1 }
  const OFICIAL = { albatross_or_better: 5, eagle: 4, birdie: 3, par: 2, bogey: 1, double_or_worse: 0 }

  it('Stableford con tabla propia: la guarda en stableford_points', () => {
    const fila = mapTournamentForInsert(config({ format: 'stableford', stableford_config: { points_table: PROPIA } }), META)
    expect(fila.stableford_points).toEqual(PROPIA)
  })

  it('con la oficial, sin tabla o en otro formato: no nombra la columna (la base puede no tenerla todavía)', () => {
    for (const c of [
      config({ format: 'stableford', stableford_config: { points_table: OFICIAL } }),
      config({ format: 'stableford' }),
      config({ format: 'stroke_play', stableford_config: { points_table: PROPIA } }),
    ]) {
      expect(mapTournamentForInsert(c, META)).not.toHaveProperty('stableford_points')
    }
  })

  it('una tabla propia inválida no se guarda como oficial en silencio: lanza', () => {
    const mala = { ...PROPIA, par: 9 }
    expect(() => mapTournamentForInsert(config({ format: 'stableford', stableford_config: { points_table: mala } }), META)).toThrow()
  })
})

describe('bracket_mode con las llaves apagadas (LLAVES_DE_MATCH_PLAY_VISIBLES = false)', () => {
  it('ningún borrador nombra la columna: match play con llave, uno contra uno o sin config, y los otros formatos', () => {
    for (const c of [
      config({ format: 'match_play', match_play_config: { bracket_mode: 'single_elimination' } as TournamentConfig['match_play_config'] }),
      config({ format: 'match_play', match_play_config: { bracket_mode: 'one_vs_one' } as TournamentConfig['match_play_config'] }),
      config({ format: 'match_play' }),
      config({ format: 'stroke_play' }),
    ]) {
      expect(mapTournamentForInsert(c, META)).not.toHaveProperty('bracket_mode')
    }
  })
})
