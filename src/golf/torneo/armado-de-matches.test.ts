import { describe, it, expect } from 'vitest'
import { anotadorPropuesto, compararParaElCruce, planDeMatches, type JugadorParaArmar, type MatchParaArmar } from './armado-de-matches'

const j = (id: string, lado: 'A' | 'B', indice: number | null, userId: string | null = `u-${id}`, nombre = id): JugadorParaArmar =>
  ({ id, nombre, lado, indice, userId })
const match = (id: string, orden: number, jugadores: MatchParaArmar['jugadores'] = [], anotadorUserId: string | null = null): MatchParaArmar =>
  ({ id, nombre: `Match ${orden + 1}`, orden, anotadorUserId, jugadores })
const enMatch = (x: JugadorParaArmar, aprobado = true) => ({ ...x, aprobado })

describe('compararParaElCruce', () => {
  it('índice más bajo primero, sin índice al final, empate por nombre y después por id', () => {
    const lista = [j('c', 'A', null, null, 'Carlos'), j('b', 'A', 5.2), j('a', 'A', 5.2, null, 'Ana'), j('z', 'A', 0), j('d', 'A', null, null, 'Ana'), j('e', 'A', null, null, 'Ana')]
    expect(lista.sort(compararParaElCruce).map((x) => x.id)).toEqual(['z', 'a', 'b', 'd', 'e', 'c'])
  })
  it('un índice negativo (plus) es mejor que 0', () => {
    expect([j('a', 'A', 0), j('b', 'A', -1.5)].sort(compararParaElCruce).map((x) => x.id)).toEqual(['b', 'a'])
  })
})

describe('anotadorPropuesto', () => {
  it('con cuenta, el lado A antes que el B; sin cuenta nadie', () => {
    expect(anotadorPropuesto([{ lado: 'B', userId: 'ub' }, { lado: 'A', userId: 'ua' }])).toBe('ua')
    expect(anotadorPropuesto([{ lado: 'B', userId: 'ub' }, { lado: 'A', userId: null }])).toBe('ub')
    expect(anotadorPropuesto([{ lado: 'A', userId: null }, { lado: 'B', userId: null }])).toBeNull()
    // Fuera de copa (pareja): el primero con cuenta, en el orden dado.
    expect(anotadorPropuesto([{ lado: null, userId: null }, { lado: null, userId: 'u2' }, { lado: null, userId: 'u3' }])).toBe('u2')
  })
})

describe('planDeMatches', () => {
  it('6 contra 6 sin matches: cruza por índice y crea Match 1…6 en orden, con anotador del primer equipo', () => {
    const libres = [
      j('j3', 'A', 20), j('j1', 'A', 5), j('j2', 'A', 12), j('j4', 'A', 25), j('j5', 'A', 30), j('j6', 'A', null),
      j('s2', 'B', 9), j('s1', 'B', 3), j('s3', 'B', 14), j('s4', 'B', 18), j('s6', 'B', null), j('s5', 'B', 22),
    ]
    const plan = planDeMatches(libres, [])
    expect(plan.matches.map((m) => [m.nombre, m.agregar, m.anotadorUserId])).toEqual([
      ['Match 1', ['j1', 's1'], 'u-j1'],
      ['Match 2', ['j2', 's2'], 'u-j2'],
      ['Match 3', ['j3', 's3'], 'u-j3'],
      ['Match 4', ['j4', 's4'], 'u-j4'],
      ['Match 5', ['j5', 's5'], 'u-j5'],
      ['Match 6', ['j6', 's6'], 'u-j6'],
    ])
    expect(plan.matches.map((m) => m.destino)).toEqual([0, 1, 2, 3, 4, 5].map((orden) => ({ tipo: 'nuevo', orden })))
    expect(plan.sinRival).toEqual([])
    expect(plan.sinAnotador).toEqual([])
  })

  it('equipos desiguales: el que sobra queda solo en su match y se avisa', () => {
    const plan = planDeMatches([j('j1', 'A', 5), j('j2', 'A', 8), j('j3', 'A', 9, null, 'Toño'), j('s1', 'B', 4)], [])
    expect(plan.matches.map((m) => m.agregar)).toEqual([['j1', 's1'], ['j2'], ['j3']])
    expect(plan.sinRival).toEqual([{ nombre: 'j2', match: 'Match 2' }, { nombre: 'Toño', match: 'Match 3' }])
    // Toño no tiene cuenta y está solo: su match queda sin anotador.
    expect(plan.sinAnotador).toEqual(['Match 3'])
  })

  it('sin cuenta en el primer equipo anota el del segundo; sin cuenta en ninguno, sin anotador', () => {
    const plan = planDeMatches([j('j1', 'A', 1, null), j('s1', 'B', 1), j('j2', 'A', 2, null), j('s2', 'B', 2, null)], [])
    expect(plan.matches.map((m) => m.anotadorUserId)).toEqual(['u-s1', null])
    expect(plan.sinAnotador).toEqual(['Match 2'])
  })

  it('usa primero los matches vacíos que ya existen, en su orden, y después crea con el número siguiente', () => {
    const existentes = [match('m1', 0), match('m3', 2), match('m2', 1)]
    const plan = planDeMatches([j('j1', 'A', 1), j('s1', 'B', 1), j('j2', 'A', 2), j('s2', 'B', 2), j('j3', 'A', 3), j('s3', 'B', 3), j('j4', 'A', 4), j('s4', 'B', 4)], existentes)
    expect(plan.matches.map((m) => [m.destino, m.nombre])).toEqual([
      [{ tipo: 'existente', id: 'm1' }, 'Match 1'],
      [{ tipo: 'existente', id: 'm3' }, 'Match 3'],
      [{ tipo: 'existente', id: 'm2' }, 'Match 2'],
      [{ tipo: 'nuevo', orden: 3 }, 'Match 4'],
    ])
  })

  it('un match vacío que ya tiene anotador lo conserva (no se pisa)', () => {
    const plan = planDeMatches([j('j1', 'A', 1), j('s1', 'B', 1)], [match('m1', 0, [], 'u-org')])
    expect(plan.matches[0].anotadorUserId).toBeNull()
    expect(plan.sinAnotador).toEqual([])
  })

  it('un match a medias se completa con el del otro equipo de índice más cercano, antes del cruce', () => {
    const solo = j('jx', 'A', 15)
    const existentes = [match('m1', 0, [enMatch(solo)])]
    const plan = planDeMatches([j('s1', 'B', 2), j('s2', 'B', 14), j('s3', 'B', 17), j('j1', 'A', 1), j('j2', 'A', 3)], existentes)
    expect(plan.matches.map((m) => [m.nombre, m.agregar, m.anotadorUserId])).toEqual([
      ['Match 1', ['s2'], 'u-jx'],
      ['Match 2', ['j1', 's1'], 'u-j1'],
      ['Match 3', ['j2', 's3'], 'u-j2'],
    ])
  })

  it('a medias con un jugador sin índice: le toca el último del otro equipo (no se le quita el mejor a otro)', () => {
    const plan = planDeMatches([j('s1', 'B', 2), j('s2', 'B', 9)], [match('m1', 0, [enMatch(j('jx', 'A', null))])])
    expect(plan.matches[0].agregar).toEqual(['s2'])
    expect(plan.matches[1].agregar).toEqual(['s1'])
  })

  it('no toca un match a medias si su equipo rival ya no tiene libres, ni uno con un pendiente solo', () => {
    const plan = planDeMatches(
      [j('j1', 'A', 1)],
      [match('m1', 0, [enMatch(j('jx', 'A', 3))]), match('m2', 1, [enMatch(j('sp', 'B', 3), false)])],
    )
    // m2 tiene a alguien (pendiente): no es vacío. j1 va a un match nuevo, solo.
    expect(plan.matches.map((m) => [m.destino, m.agregar])).toEqual([[{ tipo: 'nuevo', orden: 2 }, ['j1']]])
    expect(plan.sinRival).toEqual([{ nombre: 'j1', match: 'Match 3' }])
  })

  it('un match a medias con anotador no se toca; sin libres no hay plan', () => {
    const plan = planDeMatches([j('s1', 'B', 1)], [match('m1', 0, [enMatch(j('jx', 'A', 3))], 'u-jx')])
    expect(plan.matches).toEqual([{ destino: { tipo: 'existente', id: 'm1' }, nombre: 'Match 1', agregar: ['s1'], anotadorUserId: null }])
    expect(planDeMatches([], [match('m1', 0)])).toEqual({ matches: [], sinRival: [], sinAnotador: [] })
  })
})
