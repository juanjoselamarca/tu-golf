import { describe, it, expect } from 'vitest'
import { anotadoresPorSalida, anotadorPropuesto, compararParaElCruce, planDeMatches, type GrupoDeLaSalida, type JugadorParaArmar, type MatchParaArmar } from './armado-de-matches'

const j = (id: string, lado: 'A' | 'B', indice: number | null, userId: string | null = `u-${id}`, nombre = id): JugadorParaArmar =>
  ({ id, nombre, lado, indice, userId })
const match = (id: string, orden: number, jugadores: MatchParaArmar['jugadores'] = []): MatchParaArmar =>
  ({ id, nombre: `Match ${orden + 1}`, orden, jugadores })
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
  it('6 contra 6 sin matches: cruza por índice y crea Match 1…6 en orden', () => {
    const libres = [
      j('j3', 'A', 20), j('j1', 'A', 5), j('j2', 'A', 12), j('j4', 'A', 25), j('j5', 'A', 30), j('j6', 'A', null),
      j('s2', 'B', 9), j('s1', 'B', 3), j('s3', 'B', 14), j('s4', 'B', 18), j('s6', 'B', null), j('s5', 'B', 22),
    ]
    const plan = planDeMatches(libres, [])
    expect(plan.matches.map((m) => [m.nombre, m.agregar])).toEqual([
      ['Match 1', ['j1', 's1']],
      ['Match 2', ['j2', 's2']],
      ['Match 3', ['j3', 's3']],
      ['Match 4', ['j4', 's4']],
      ['Match 5', ['j5', 's5']],
      ['Match 6', ['j6', 's6']],
    ])
    expect(plan.matches.map((m) => m.destino)).toEqual([0, 1, 2, 3, 4, 5].map((orden) => ({ tipo: 'nuevo', orden })))
    expect(plan.sinRival).toEqual([])
  })

  it('equipos desiguales: el que sobra queda solo en su match y se avisa', () => {
    const plan = planDeMatches([j('j1', 'A', 5), j('j2', 'A', 8), j('j3', 'A', 9, null, 'Toño'), j('s1', 'B', 4)], [])
    expect(plan.matches.map((m) => m.agregar)).toEqual([['j1', 's1'], ['j2'], ['j3']])
    expect(plan.sinRival).toEqual([{ nombre: 'j2', match: 'Match 2' }, { nombre: 'Toño', match: 'Match 3' }])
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

  it('un match a medias se completa con el del otro equipo de índice más cercano, antes del cruce', () => {
    const solo = j('jx', 'A', 15)
    const existentes = [match('m1', 0, [enMatch(solo)])]
    const plan = planDeMatches([j('s1', 'B', 2), j('s2', 'B', 14), j('s3', 'B', 17), j('j1', 'A', 1), j('j2', 'A', 3)], existentes)
    expect(plan.matches.map((m) => [m.nombre, m.agregar])).toEqual([
      ['Match 1', ['s2']],
      ['Match 2', ['j1', 's1']],
      ['Match 3', ['j2', 's3']],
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

  it('sin libres no hay plan', () => {
    expect(planDeMatches([], [match('m1', 0)])).toEqual({ matches: [], sinRival: [] })
  })
})

const T1 = '2026-12-10T11:00:00.000Z'
const T2 = '2026-12-10T11:10:00.000Z'
const g = (id: string, tee: string | null, jugadores: GrupoDeLaSalida['jugadores'], anotadorUserId: string | null = null): GrupoDeLaSalida =>
  ({ id, nombre: id, tee_time: tee, anotadorUserId, jugadores })

describe('anotadoresPorSalida (uno por salida)', () => {
  it('un anotador que no juega el torneo (elegido con el buscador) se respeta y se extiende a la salida', () => {
    const r = anotadoresPorSalida(
      [
        { ...g('m1', T1, [{ lado: 'A', userId: 'ua1' }]), anotadorUserId: 'u-padre' },
        g('m2', T1, [{ lado: 'A', userId: 'ua2' }]),
      ],
      'org',
      new Map([['p1', 'ua1'], ['p2', 'ua2']]),
    )
    expect(r).toEqual([{ grupos: ['m1', 'm2'], nombres: ['m1', 'm2'], userId: 'u-padre', yaTiene: false }])
  })

  it('dos matches por salida: anota el primero con cuenta del primer match (lado A antes que B), para los dos', () => {
    const r = anotadoresPorSalida([
      g('m1', T1, [{ lado: 'A', userId: null }, { lado: 'B', userId: 'ub1' }]),
      g('m2', T1, [{ lado: 'A', userId: 'ua2' }, { lado: 'B', userId: 'ub2' }]),
      g('m3', T2, [{ lado: 'B', userId: 'ub3' }, { lado: 'A', userId: 'ua3' }]),
    ], undefined, new Map())
    expect(r).toEqual([
      { grupos: ['m1', 'm2'], nombres: ['m1', 'm2'], userId: 'ub1', yaTiene: false },
      { grupos: ['m3'], nombres: ['m3'], userId: 'ua3', yaTiene: false },
    ])
  })

  it('nadie con cuenta en la salida: null; el que juega en otro match de la salida sí sirve', () => {
    const r = anotadoresPorSalida([
      g('m1', T1, [{ lado: 'A', userId: null }]),
      g('m2', T1, [{ lado: 'A', userId: 'u2' }]),
      g('m3', T2, [{ lado: 'A', userId: null }, { lado: 'B', userId: null }]),
    ], undefined, new Map())
    expect(r.map((s) => s.userId)).toEqual(['u2', null])
  })

  it('respeta el anotador del comité (jugador de la salida u organizador) y lo extiende; reemplaza uno que ya no sale', () => {
    const r = anotadoresPorSalida([
      g('m1', T1, [{ lado: 'A', userId: 'u1' }], null),
      g('m2', T1, [{ lado: 'A', userId: 'u2' }], 'u2'),
      g('m3', T2, [{ lado: 'A', userId: 'u3' }], 'org'),
      g('m4', T2, [{ lado: 'A', userId: 'u4' }], 'org'),
      g('m5', null, [{ lado: 'A', userId: 'u5' }], 'u-que-se-fue'),
    ], 'org', new Map([['p-otro', 'u-que-se-fue']]))
    expect(r.map((s) => [s.userId, s.yaTiene])).toEqual([['u2', false], ['org', true], ['u5', false]])
  })

  it('grupos sin hora son cada uno su salida; los vacíos no cuentan', () => {
    const r = anotadoresPorSalida([g('a', null, [{ lado: null, userId: 'ua' }]), g('b', null, [{ lado: null, userId: 'ub' }]), g('c', T1, [])], undefined, new Map())
    expect(r.map((s) => s.grupos)).toEqual([['a'], ['b']])
  })
})
