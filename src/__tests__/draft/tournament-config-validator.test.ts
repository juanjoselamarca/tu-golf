// src/__tests__/draft/tournament-config-validator.test.ts
//
// Tests del validador de reglas invariantes de golf. Cobertura mínima del
// plan (Task 7): 7 casos. Usamos una factory inline `makeBaseConfig()` para
// no depender de `createInitialConfig` (que se crea en paralelo por otro
// agente; cuando exista, este test sigue siendo válido).
import { describe, it, expect } from 'vitest'
import { validateGolfRules } from '@/golf/tournament-config-validator'
import type { TournamentConfig } from '@/lib/draft/types'

function makeBaseConfig(): TournamentConfig {
  return {
    schema_version: 1,
    name: '',
    date_start: null,
    cover_image_url: null,
    format: 'stroke_play',
    modo: 'gross',
    use_handicap: false,
    categories: [
      {
        id: 'cat-general',
        name: 'General',
        handicap_min: 0,
        handicap_max: 54,
        gender: null,
      },
    ],
    rounds: [
      {
        round_number: 1,
        date: null,
        course_id: null,
        hole_count: 18,
        tee_assignment_mode: 'per_player',
      },
    ],
    registration: { mode: 'open_with_code' },
    prizes: [],
    is_practice: false,
    pending_confirmations: [],
  }
}

describe('validateGolfRules', () => {
  it('config inicial es válido (errors vacío; warnings solo si faltan campos)', () => {
    const r = validateGolfRules(makeBaseConfig())
    expect(r.errors).toEqual([])
  })

  it('scramble sin team_config tira error', () => {
    const c = makeBaseConfig()
    c.format = 'scramble'
    const r = validateGolfRules(c)
    expect(r.errors.some((e) => e.code === 'scramble_requires_team_config')).toBe(true)
  })

  it('copa por equipos: los dos equipos necesitan nombre distinto', () => {
    const c = makeBaseConfig()
    c.format = 'match_play'
    const cat = c.categories[0]
    c.categories = [{ ...cat, id: 'a', name: 'Junior' }, { ...cat, id: 'b', name: ' junior' }]
    expect(validateGolfRules(c).errors.some((e) => e.code === 'copa_team_names')).toBe(true)
    c.categories[1].name = 'Senior'
    expect(validateGolfRules(c).errors.some((e) => e.code === 'copa_team_names')).toBe(false)
    // Fuera de match play, dos categorías con el mismo nombre no son asunto de esta regla.
    c.format = 'stroke_play'
    c.categories[1].name = 'Junior'
    expect(validateGolfRules(c).errors.some((e) => e.code === 'copa_team_names')).toBe(false)
  })

  it('match_play sin match_play_config tira error', () => {
    const c = makeBaseConfig()
    c.format = 'match_play'
    const r = validateGolfRules(c)
    expect(r.errors.some((e) => e.code === 'match_play_requires_config')).toBe(true)
  })

  it('stableford con modo gross es válido (Scratch Stableford, USGA / R&A)', () => {
    const c = makeBaseConfig()
    c.format = 'stableford'
    c.modo = 'gross'
    const r = validateGolfRules(c)
    expect(r.errors.some((e) => e.code === 'stableford_must_be_neto')).toBe(false)
    // El motor calcula puntos gross y neto en paralelo: no hay razón de bloquear.
  })

  it('stableford con modo neto sigue siendo válido (stableford clásico)', () => {
    const c = makeBaseConfig()
    c.format = 'stableford'
    c.modo = 'neto'
    const r = validateGolfRules(c)
    expect(r.errors.some((e) => e.code === 'stableford_must_be_neto')).toBe(false)
  })

  it('rondas con round_number duplicado tiran error', () => {
    const c = makeBaseConfig()
    c.rounds = [
      { round_number: 1, date: null, course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' },
      { round_number: 1, date: null, course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' },
    ]
    const r = validateGolfRules(c)
    expect(r.errors.some((e) => e.code === 'duplicate_round_number')).toBe(true)
  })

  it('más de una ronda: too_many_rounds (la tarjeta del grupo es de una sola ronda); una ronda no', () => {
    const c = makeBaseConfig()
    expect(validateGolfRules(c).errors.some((e) => e.code === 'too_many_rounds')).toBe(false)
    c.rounds = [
      { round_number: 1, date: null, course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' },
      { round_number: 2, date: null, course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' },
    ]
    expect(validateGolfRules(c).errors.some((e) => e.code === 'too_many_rounds')).toBe(true)
  })

  it('rondas con hueco ({1,3}) tiran error: tienen que ser exactamente 1..N', () => {
    const c = makeBaseConfig()
    c.rounds = [
      { round_number: 1, date: null, course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' },
      { round_number: 3, date: null, course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' },
    ]
    const r = validateGolfRules(c)
    expect(r.errors.some((e) => e.code === 'rounds_not_sequential')).toBe(true)
    // {2,1} desordenado pero completo es válido.
    c.rounds = [
      { round_number: 2, date: null, course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' },
      { round_number: 1, date: null, course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' },
    ]
    expect(validateGolfRules(c).errors.some((e) => e.code === 'rounds_not_sequential')).toBe(false)
  })

  it('isReadyToCreate=false si falta name, date o course en alguna ronda', () => {
    const c = makeBaseConfig()
    expect(validateGolfRules(c).isReadyToCreate).toBe(false)
  })

  it('isReadyToCreate=true si todo está completo', () => {
    const c = makeBaseConfig()
    c.name = 'Copa Club Mayo 2026'
    c.date_start = '2026-07-12'
    c.rounds[0].date = '2026-07-12'
    c.rounds[0].course_id = '00000000-0000-0000-0000-000000000001'
    expect(validateGolfRules(c).isReadyToCreate).toBe(true)
  })
})

describe('validateGolfRules — handicap de juego (hcp_pct)', () => {
  it('sin hcp_pct o con una opción válida → sin error', () => {
    expect(validateGolfRules(makeBaseConfig()).errors.filter((e) => e.field === 'hcp_pct')).toEqual([])
    for (const p of [100, 95, 90, 85, 80, 75]) {
      const c = { ...makeBaseConfig(), hcp_pct: p }
      expect(validateGolfRules(c).errors.filter((e) => e.field === 'hcp_pct')).toEqual([])
    }
  })
  it('hcp_pct fuera de las opciones → error en el campo hcp_pct', () => {
    const c = { ...makeBaseConfig(), hcp_pct: 70 }
    const errs = validateGolfRules(c).errors.filter((e) => e.field === 'hcp_pct')
    expect(errs).toHaveLength(1)
    expect(errs[0].code).toBe('invalid_hcp_pct')
    expect(validateGolfRules(c).isReadyToCreate).toBe(false)
  })
  it('match_play_config sin handicap_diff es válido (retirado: siempre 100 % de la diferencia)', () => {
    const c: TournamentConfig = {
      ...makeBaseConfig(),
      format: 'match_play',
      modo: 'neto',
      match_play_config: { bracket_mode: 'one_vs_one', extra_holes_on_tie: true },
    }
    expect(validateGolfRules(c).errors).toEqual([])
  })
})

describe('validateGolfRules — handicap del equipo', () => {
  type TC = NonNullable<TournamentConfig['team_config']>
  const conEquipo = (format: TournamentConfig['format'], tc: Partial<TC> & Record<string, unknown>) => {
    const c = makeBaseConfig()
    c.format = format
    c.team_config = { size: 2, formation_mode: 'manual', ...tc } as TC
    return c
  }
  const codigos = (c: TournamentConfig) => validateGolfRules(c).errors.map((e) => e.code)

  it('oficial y personalizado bien formados no tiran error', () => {
    expect(codigos(conEquipo('scramble', { handicap: { modo: 'oficial' } }))).toEqual([])
    expect(codigos(conEquipo('scramble', { size: 3, handicap: { modo: 'personalizado', porcentajes: [40, 20, 10] } }))).toEqual([])
    expect(codigos(conEquipo('foursome', { handicap: { modo: 'personalizado', porcentaje_suma: 40 } }))).toEqual([])
    expect(codigos(conEquipo('scramble', {}))).toEqual([]) // ausente = oficial
  })

  it('scramble personalizado con un % por jugador de menos → team_handicap_pcts_length', () => {
    const c = conEquipo('scramble', { size: 3, handicap: { modo: 'personalizado', porcentajes: [35, 15] } })
    expect(codigos(c)).toEqual(['team_handicap_pcts_length'])
  })

  it('scramble personalizado con un % fuera de 0-100 → team_handicap_pcts_length', () => {
    const c = conEquipo('scramble', { handicap: { modo: 'personalizado', porcentajes: [120, 15] } })
    expect(codigos(c)).toEqual(['team_handicap_pcts_length'])
  })

  it('personalizado sin porcentajes o con la forma del otro formato → team_handicap_shape', () => {
    expect(codigos(conEquipo('scramble', { handicap: { modo: 'personalizado' } as never }))).toEqual(['team_handicap_shape'])
    expect(codigos(conEquipo('scramble', { handicap: { modo: 'personalizado', porcentaje_suma: 50 } }))).toEqual(['team_handicap_shape'])
    expect(codigos(conEquipo('foursome', { handicap: { modo: 'personalizado', porcentajes: [35, 15] } }))).toEqual(['team_handicap_shape'])
  })

  it('scramble personalizado con un % con decimales → team_handicap_pcts_length', () => {
    const c = conEquipo('scramble', { handicap: { modo: 'personalizado', porcentajes: [35.5, 15] } })
    expect(codigos(c)).toEqual(['team_handicap_pcts_length'])
  })

  it('scramble personalizado que suma más de 100 % → aviso (no bloquea)', () => {
    const avisos = (c: TournamentConfig) => validateGolfRules(c).warnings.map((w) => w.code)
    const alto = conEquipo('scramble', { size: 4, handicap: { modo: 'personalizado', porcentajes: [40, 30, 20, 20] } })
    expect(avisos(alto)).toContain('team_handicap_pcts_sum')
    expect(codigos(alto)).toEqual([])
    expect(avisos(conEquipo('scramble', { size: 4, handicap: { modo: 'personalizado', porcentajes: [40, 30, 20, 10] } })))
      .not.toContain('team_handicap_pcts_sum')
    expect(avisos(conEquipo('scramble', { handicap: { modo: 'oficial' } }))).not.toContain('team_handicap_pcts_sum')
  })

  it('foursome con equipos de más de 2 → foursome_team_size', () => {
    expect(codigos(conEquipo('foursome', { size: 4, handicap: { modo: 'oficial' } }))).toEqual(['foursome_team_size'])
  })

  it('best ball no usa team_config.handicap: no se valida', () => {
    expect(codigos(conEquipo('best_ball', { handicap: { modo: 'personalizado', porcentajes: [1] } }))).toEqual([])
  })
})

describe('validateGolfRules — tabla de puntos Stableford monotónica', () => {
  const ESTANDAR = { albatross_or_better: 5, eagle: 4, birdie: 3, par: 2, bogey: 1, double_or_worse: 0 }
  const conTabla = (points_table: typeof ESTANDAR) => {
    const c = makeBaseConfig()
    c.format = 'stableford'
    c.stableford_config = { points_table }
    return validateGolfRules(c).errors.some((e) => e.code === 'stableford_points_not_monotonic')
  }

  it('la tabla estándar (5-4-3-2-1-0) y la modificada (8,5,2,0,-1,-3) son válidas', () => {
    expect(conTabla(ESTANDAR)).toBe(false)
    expect(conTabla({ albatross_or_better: 8, eagle: 5, birdie: 2, par: 0, bogey: -1, double_or_worse: -3 })).toBe(false)
  })

  it('albatros que no supera al eagle → error', () => {
    expect(conTabla({ ...ESTANDAR, albatross_or_better: 4 })).toBe(true)
  })

  it('doble bogey o peor que iguala o supera al bogey → error', () => {
    expect(conTabla({ ...ESTANDAR, double_or_worse: 1 })).toBe(true)
    expect(conTabla({ ...ESTANDAR, double_or_worse: 2 })).toBe(true)
  })

  it('los escalones del medio siguen validándose', () => {
    expect(conTabla({ ...ESTANDAR, birdie: 2 })).toBe(true)
  })
})
