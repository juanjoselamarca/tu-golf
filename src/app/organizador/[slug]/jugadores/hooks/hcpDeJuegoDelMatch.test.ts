import { describe, expect, it } from 'vitest'
import { hcpDeJuegoDelMatch, matchConGolpes } from './hcpDeJuegoDelMatch'
import type { Player, Tournament } from '../types'

const torneo = (over: Partial<Tournament> = {}): Tournament => ({
  id: 't', name: 'Ryder', slug: 'ryder', course_id: 'c', status: 'open', format: 'match_play', modo_juego: 'neto', hcp_calc_mode: 'raw',
  courses: { name: 'Los Leones', slope_rating: 113, course_rating: 72, par_total: 72 } as Tournament['courses'], ...over,
})
const jugador = (id: string, hcp: number | null): Player => ({ id, handicap_at_registration: hcp, profiles: null, categories: null } as unknown as Player)
const torneoHcp = { tees: null, courses: null, escala: { hoyos: 9 as const, hoyoInicio: 1 as const } }
const tees = { courseTees: [], catalogo: [], cargados: true }

describe('matchConGolpes', () => {
  it('solo match play neto (en gross nadie recibe golpes; en stroke play no hay rival)', () => {
    expect(matchConGolpes({ format: 'match_play', modo_juego: 'neto' })).toBe(true)
    expect(matchConGolpes({ format: 'match_play', modo_juego: 'gross' })).toBe(false)
    expect(matchConGolpes({ format: 'match_play', modo_juego: null })).toBe(false)
    expect(matchConGolpes({ format: 'stroke_play', modo_juego: 'neto' })).toBe(false)
  })
})

describe('hcpDeJuegoDelMatch', () => {
  it('null fuera de match play neto o con los tees sin leer (no se muestra un número a medias)', () => {
    const players = [jugador('a', 10)]
    expect(hcpDeJuegoDelMatch({ tournament: torneo({ modo_juego: 'gross' }), torneoHcp, players, tees })).toBeNull()
    expect(hcpDeJuegoDelMatch({ tournament: torneo(), torneoHcp, players, tees: { ...tees, cargados: false } })).toBeNull()
  })
  it('raw: el HCP inscrito de cada uno; sin dato o desconocido, null', () => {
    const hcp = hcpDeJuegoDelMatch({ tournament: torneo(), torneoHcp, players: [jugador('a', 10), jugador('b', null)], tees })!
    expect(hcp('a')).toBe(10)
    expect(hcp('b')).toBeNull()
    expect(hcp('zz')).toBeNull()
  })
})
