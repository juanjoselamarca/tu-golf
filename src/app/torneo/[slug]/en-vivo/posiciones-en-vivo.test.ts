import { describe, expect, it } from 'vitest'
import type { LiveTeam } from './types'
import { liderDeEquipos } from './posiciones-en-vivo'

const equipo = (id: string, vs_par: number, thru: number, extra: Partial<LiveTeam> = {}): LiveTeam => ({
  id, name: id, players: [], team_scores_per_hole: [], team_total: 0, vs_par, thru, modo: 'neto', clave_empate: thru > 0 ? `k${vs_par}` : null, ...extra,
})

describe('liderDeEquipos (quién lidera, de la misma tabla del en vivo)', () => {
  it('el primero del orden del motor, con su score', () => {
    expect(liderDeEquipos([equipo('P1 Lamarca', -3, 9), equipo('P2 Ross', -2, 9), equipo('P5', 0, 0)], 'neto'))
      .toEqual({ ids: ['P1 Lamarca'], nombres: ['P1 Lamarca'], vsPar: -3 })
  })
  it('empate sin desempatar: los dos', () => {
    expect(liderDeEquipos([equipo('P1', -3, 5), equipo('P2', -3, 5), equipo('P3', -1, 5)], 'neto'))
      .toEqual({ ids: ['P1', 'P2'], nombres: ['P1', 'P2'], vsPar: -3 })
  })
  it('empate que separó el countback (claves distintas): lidera solo el de arriba, como en la tabla', () => {
    const lider = liderDeEquipos([equipo('P1', -3, 9, { clave_empate: 'a' }), equipo('P2', -3, 9, { clave_empate: 'b' })], 'neto')
    expect(lider).toEqual({ ids: ['P1'], nombres: ['P1'], vsPar: -3 })
  })
  it('nadie ha jugado un hoyo: no hay líder', () => {
    expect(liderDeEquipos([equipo('P1', 0, 0), equipo('P2', 0, 0)], 'neto')).toBeNull()
    expect(liderDeEquipos([], 'neto')).toBeNull()
  })
  it('la tabla viene en bruto y el torneo es neto (vista bruta): no se afirma un líder', () => {
    expect(liderDeEquipos([equipo('P1', -1, 9, { modo: 'gross' })], 'neto')).toBeNull()
  })
})
