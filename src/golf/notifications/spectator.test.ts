import { describe, it, expect } from 'vitest'
import {
  buildSpectatorNotification,
  buildCollapsedBody,
  buildTeamsFinalNotification,
  buildTeamSpectatorNotification,
  hasAnyScore,
  shouldNotifySpectators,
  sortSpectatorPlayers,
  spectatorTag,
  spectatorTeamTag,
  SPECTATOR_COPY,
  type SpectatorPlayer,
} from './spectator'
import type { TeamRow } from './team-notification'

const p = (nombre: string, vsPar: number, holesCompleted: number, extra: Partial<SpectatorPlayer> = {}): SpectatorPlayer =>
  ({ nombre, vsPar, holesCompleted, totalHoles: 9, ...extra })

describe('buildSpectatorNotification — regresión "H0 / Lamarca E" (inbox f6cca8e3)', () => {
  // Reproducción exacta: Juanjo siguió su ronda desde /en-vivo antes de salir al
  // tee. maxHolesCompleted=0, vsPar=0. Prod mostró "Club de Golf Los Leones · H0"
  // y "Lamarca E".
  const repro = buildSpectatorNotification({
    courseName: 'Club de Golf Los Leones',
    codigo: '4YDC3G',
    totalHoles: 9,
    hoyosCerrados: 0,
    players: [p('Juan José Lamarca', 0, 0)],
  })

  it('nunca muestra "H0" ni un hoyo cero', () => {
    expect(repro.title).not.toMatch(/H0|Hoyo 0|Thru 0/)
    expect(repro.title).toBe(`Club de Golf Los Leones · ${SPECTATOR_COPY.notStarted}`)
  })

  it('no dice "E" (even) de un jugador que no empezó', () => {
    expect(repro.body).not.toContain('Lamarca E')
    expect(repro.body).toBe(SPECTATOR_COPY.noScoresYet)
  })

  it('tag y url por ronda', () => {
    expect(repro.tag).toBe(spectatorTag('4YDC3G'))
    expect(repro.url).toBe('/ronda-libre/4YDC3G')
    expect(repro.finished).toBe(false)
  })
})

describe('buildSpectatorNotification — avance con la convención PGA (Thru = hoyos terminados)', () => {
  it('terminó el hoyo 3 de 9 → "Thru 3" (no "Hoyo 4", no "H3")', () => {
    const n = buildSpectatorNotification({
      courseName: 'Club de Golf Los Leones', codigo: 'X', totalHoles: 9, hoyosCerrados: 3,
      players: [p('Juan José Lamarca', 4, 3)],
    })
    expect(n.title).toBe('Club de Golf Los Leones · Thru 3')
    expect(n.body).toBe('Lamarca +4')
  })

  it('cuenta los hoyos que cerró todo el grupo, no los del más adelantado', () => {
    const n = buildSpectatorNotification({
      courseName: 'Los Leones', codigo: 'X', totalHoles: 18, hoyosCerrados: 5,
      players: [p('A Uno', 1, 5), p('B Dos', -1, 7), p('C Tres', 0, 5)],
    })
    expect(n.title).toBe('Los Leones · Thru 5')
  })

  it('todos terminaron pero la ronda no está cerrada → "Thru F", como el marcador', () => {
    const n = buildSpectatorNotification({
      courseName: 'Los Leones', codigo: 'X', totalHoles: 9, hoyosCerrados: 9,
      players: [p('A Uno', 2, 9)],
    })
    expect(n.title).toBe('Los Leones · Thru F')
  })

  it('sin totalHoles explícito toma el declarado por los jugadores', () => {
    const n = buildSpectatorNotification({
      courseName: 'Los Leones', codigo: 'X', hoyosCerrados: 9,
      players: [p('A Uno', 2, 9, { totalHoles: 9 })],
    })
    expect(n.title).toBe('Los Leones · Thru F')
  })

  it('ronda finalizada → "Resultado final" con url ?finished=true', () => {
    const n = buildSpectatorNotification({
      courseName: 'Los Leones', codigo: 'ABC', totalHoles: 9, hoyosCerrados: 9, finished: true,
      players: [p('A Uno', 2, 9)],
    })
    expect(n.title).toBe('Resultado final · Los Leones')
    expect(n.url).toBe('/ronda-libre/ABC?finished=true')
    expect(n.finished).toBe(true)
  })
})

describe('buildCollapsedBody', () => {
  it('ordena por vs-par (mismo cuerpo en cliente y servidor: sin GWI)', () => {
    const body = buildCollapsedBody([
      p('Pedro González', -1, 7),
      p('Juan Lamarca', -3, 7),
      p('Ana Silva', 0, 5),
    ])
    expect(body).toBe('Lamarca -3 | González -1 | Silva E')
    expect(body).not.toMatch(/%/)
  })

  it('el apellido nunca es la cola del nombre (Sr., Jr., «B.»): padre e hijo del LB Open (inbox 22757191)', () => {
    const body = buildCollapsedBody([
      p('Alberto Chadwick Sr.', -1, 4),
      p('Jorge Lamarca B.', 0, 4),
      p('Juan Pablo Pérez González', 1, 4),
    ])
    expect(body).toBe('Chadwick -1 | Lamarca E | Pérez +1')
  })

  it('el que no empezó va al final con "—", no con "E"', () => {
    const body = buildCollapsedBody([p('Ana Silva', 0, 0), p('Juan Lamarca', 2, 3)])
    expect(body).toBe('Lamarca +2 | Silva —')
  })

  it('máximo 4 jugadores', () => {
    const body = buildCollapsedBody([1, 2, 3, 4, 5].map(i => p(`Jugador N${i}`, i, 2)))
    expect(body.split(' | ')).toHaveLength(4)
  })

  it('nombre con espacios múltiples o de una palabra', () => {
    expect(buildCollapsedBody([p('  Juan   Lamarca ', 1, 1)])).toBe('Lamarca +1')
    expect(buildCollapsedBody([p('Tiger', -2, 1)])).toBe('Tiger -2')
  })
})

describe('sortSpectatorPlayers', () => {
  it('no muta el array de entrada', () => {
    const input = [p('B', 1, 1), p('A', -1, 1)]
    const copy = [...input]
    sortSpectatorPlayers(input)
    expect(input).toEqual(copy)
  })
})

describe('shouldNotifySpectators — un resumen por hoyo cerrado por el grupo (LB Open, 10-dic-2026)', () => {
  it('ronda en curso sin ningún hoyo cerrado → no se avisa (ni "Por comenzar · Aún sin puntajes")', () => {
    expect(shouldNotifySpectators(0, false)).toBe(false)
    expect(hasAnyScore([p('Alberto Chadwick', 0, 0)])).toBe(false)
  })

  it('un jugador que terminó el hoyo no basta: avisa cuando lo cierra todo el grupo', () => {
    expect(hasAnyScore([p('Alberto Chadwick', 1, 1), p('Papa', 0, 0)])).toBe(true)
    expect(shouldNotifySpectators(0, false)).toBe(false)
    expect(shouldNotifySpectators(1, false)).toBe(true)
  })

  it('el resultado final sale siempre, aunque la ronda se cierre sin puntajes', () => {
    expect(shouldNotifySpectators(0, true)).toBe(true)
  })
})

describe('a shared-ball round: one notification per team', () => {
  const round = { codigo: '4YDC3G', courseName: 'Los Leones', totalHoles: 9 }
  const tigres: TeamRow = { id: 'e1', name: 'Los Tigres', position: 'T2', thru: 5, gross: { strokes: 19, vsPar: -1 }, netVsPar: -3 }

  it('a team that closed a hole, under the tag of the round', () => {
    expect(buildTeamSpectatorNotification(round, tigres)).toEqual({
      title: 'Los Tigres · Thru 5', body: 'Pos T2 · -3 neto (19 gross)', tag: `${spectatorTag('4YDC3G')}/e1`, url: '/ronda-libre/4YDC3G', finished: false,
    })
    expect(spectatorTeamTag('4YDC3G', 'e1')).toBe(`${spectatorTag('4YDC3G')}/e1`)
  })

  it('a team that ends its card is not the final of the round', () => {
    expect(buildTeamSpectatorNotification(round, { ...tigres, thru: 9 })).toMatchObject({ title: 'Los Tigres · Thru F', finished: false })
  })

  it('the final says who won, or that nobody scored', () => {
    expect(buildTeamsFinalNotification(round, [{ ...tigres, position: '1' }, { ...tigres, id: 'e2', name: 'Las Águilas', position: '2' }])).toEqual({
      title: 'Resultado final · Los Leones', body: 'Los Tigres · -3 neto (19 gross)', tag: spectatorTag('4YDC3G'), url: '/ronda-libre/4YDC3G?finished=true', finished: true,
    })
    expect(buildTeamsFinalNotification(round, []).body).toBe(SPECTATOR_COPY.noScoresYet)
  })
})

describe('lastName con un número al final', () => {
  it('«Invitado 1» va entero: el número es lo que lo distingue (no «Invitado»)', async () => {
    const { lastName } = await import('./spectator')
    expect(lastName('Invitado 1')).toBe('Invitado 1')
    expect(lastName('Invitado 2')).toBe('Invitado 2')
    expect(lastName('Juan Pérez 2')).toBe('Pérez 2')
  })
  it('los nombres reales no cambian', async () => {
    const { lastName } = await import('./spectator')
    expect(lastName('Juan José Lamarca')).toBe('Lamarca')
    expect(lastName('Alfonso Chadwick Sr.')).toBe('Chadwick')
    expect(lastName('Pancho')).toBe('Pancho')
  })
})
