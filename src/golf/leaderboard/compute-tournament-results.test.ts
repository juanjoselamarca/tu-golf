// Tests del podio oficial de torneo cerrado (1°/2° gross y neto).
//
// Canario del bug detectado en review de PR #64: en torneos gross-mode,
// el podio Neto debe salir del ranking NETO (net-vs-par), no inferirse del
// ranking primario (que trae vs-par del modo de vista = gross).

import { describe, it, expect } from 'vitest'
import type { Player } from '@/lib/golf-data'
import { buildTeamPodium, computeTournamentResults, computeTeamTournamentResults, podioDelTorneo, podioIndividual, type TeamStandingForPodium } from './compute-tournament-results'

// Player mínimo para el podio. `scores` es un array cuyo SUM = strokes gross
// (computeTournamentResults usa grossOf = suma de scores). `total` = vs-par
// del ranking en el que vive el player (gross o neto).
function mk(name: string, total: number, grossStrokes: number, over: Partial<Player> = {}): Player {
  return {
    pos: 0,
    name,
    country: 'CL',
    cat: 'General',
    hcp: 0,
    today: total,
    total,
    holes: 18,
    status: 'F',
    scores: [grossStrokes],
    claveEmpate: null,
    ...over,
  }
}

describe('computeTournamentResults — podio gross/neto independiente', () => {
  it('en torneo gross-mode, el ganador Neto sale del ranking NETO (no del gross)', () => {
    // A: mejor gross (-2, 70 strokes) pero hcp bajo → neto -1.
    // B: peor gross (+3, 75 strokes) pero hcp alto → neto -5 (gana en neto).
    // Los rankings llegan YA ordenados (cada uno por su modo).
    const playersByGross: Player[] = [mk('A', -2, 70), mk('B', 3, 75)]
    const playersByNeto: Player[] = [mk('B', -5, 75), mk('A', -1, 70)]

    const r = computeTournamentResults(playersByGross, playersByNeto, 72, null)

    expect(r).not.toBeNull()
    // Gross: A gana con 70 strokes; B segundo con 75.
    expect(r!.gross[0]).toEqual({ name: 'A', score: 70, etiqueta: '1' })
    expect(r!.gross[1]).toEqual({ name: 'B', score: 75, etiqueta: '2' })
    // Neto: B gana (NO A — ese era el bug). score = net-vs-par(-5) + par(72) = 67.
    expect(r!.neto[0]).toEqual({ name: 'B', score: 67, etiqueta: '1' })
    expect(r!.neto[1]).toEqual({ name: 'A', score: 71, etiqueta: '2' })
  })

  it('empate que el countback no separó: 1° y 2° dicen T1 los dos (como el podio), no "1° Juan / 2° Pedro"', () => {
    const gross = [mk('Juan', 0, 72, { claveEmpate: '0#0' }), mk('Pedro', 0, 72, { claveEmpate: '0#0' })]
    const neto = [mk('Pedro', -3, 72, { claveEmpate: '0#0' }), mk('Juan', -1, 72, { claveEmpate: '1#0' })]
    const r = computeTournamentResults(gross, neto, 72, null)!
    expect([r.gross[0]!.etiqueta, r.gross[1]!.etiqueta]).toEqual(['T1', 'T1'])
    expect([r.neto[0]!.etiqueta, r.neto[1]!.etiqueta]).toEqual(['1', '2'])
  })

  it('devuelve null si ningún jugador terminó', () => {
    const live: Player[] = [mk('X', -1, 71, { status: 'live' })]
    expect(computeTournamentResults(live, live, 72, null)).toBeNull()
  })

  it('promedio de campo usa los strokes gross de los finished', () => {
    const g: Player[] = [mk('A', -2, 70), mk('B', 2, 74)]
    const n: Player[] = [mk('A', -2, 70), mk('B', 2, 74)]
    const r = computeTournamentResults(g, n, 72, null)
    expect(r!.avgField).toBe(72) // (70 + 74) / 2
  })
})

describe('computeTeamTournamentResults — podio de parejas', () => {
  const mkTeam = (
    teamId: string, teamNombre: string, overUnderNeto: number,
    over: Partial<TeamStandingForPodium> = {},
  ): TeamStandingForPodium => ({
    teamId, teamNombre, overUnderNeto, overUnderGross: 0, totalStableford: 0, holesPlayed: 9, ...over,
  })

  it('arma el podio top-3 en modo neto con integrantes y score vs-par', () => {
    const ordered = [
      mkTeam('a', 'Águilas', -3),
      mkTeam('b', 'Cóndores', -1),
      mkTeam('c', 'Halcones', 0),
      mkTeam('d', 'Tordos', 2),
    ]
    const members = { a: ['Juan', 'Pedro'], b: ['Ana', 'Luis'], c: ['Nico', 'Tomás'], d: ['Pin', 'Pon'] }
    const r = computeTeamTournamentResults(ordered, members, 'neto', 'scramble')
    expect(r).not.toBeNull()
    expect(r!.teamPodium).toHaveLength(3)
    expect(r!.teamPodium![0]).toEqual({ pos: 1, etiqueta: '1', name: 'Águilas', members: 'Juan / Pedro', score: '-3' })
    expect(r!.teamPodium![1]).toEqual({ pos: 2, etiqueta: '2', name: 'Cóndores', members: 'Ana / Luis', score: '-1' })
    expect(r!.teamPodium![2]).toEqual({ pos: 3, etiqueta: '3', name: 'Halcones', members: 'Nico / Tomás', score: 'E' })
    // En torneo por equipos el podio individual va nulo.
    expect(r!.gross).toEqual([])
    expect(r!.neto).toEqual([])
  })

  it('empate que el countback no separó: el podio dice T1 y T1 (como la tabla), el siguiente 3', () => {
    const ordered = [
      mkTeam('a', 'A', -3, { claveEmpate: '0#0' }),
      mkTeam('b', 'B', -3, { claveEmpate: '0#0' }),
      mkTeam('c', 'C', 1, { claveEmpate: '1#0' }),
    ]
    const r = computeTeamTournamentResults(ordered, { a: [], b: [], c: [] }, 'neto', 'scramble')
    expect(r!.teamPodium!.map((t) => [t.pos, t.etiqueta])).toEqual([[1, 'T1'], [1, 'T1'], [3, '3']])
  })

  it('el corte es por lugar: con 1, 2, T3, T3 el top 3 trae a los dos T3 (no deja fuera al segundo)', () => {
    const ordered = [
      mkTeam('a', 'A', -4, { claveEmpate: '0#0' }),
      mkTeam('b', 'B', -2, { claveEmpate: '1#0' }),
      mkTeam('c', 'C', 0, { claveEmpate: '2#0' }),
      mkTeam('d', 'D', 0, { claveEmpate: '2#0' }),
      mkTeam('e', 'E', 3, { claveEmpate: '3#0' }),
    ]
    const r = computeTeamTournamentResults(ordered, { a: [], b: [], c: [], d: [], e: [] }, 'neto', 'scramble')
    expect(r!.teamPodium!.map((t) => [t.name, t.etiqueta])).toEqual([['A', '1'], ['B', '2'], ['C', 'T3'], ['D', 'T3']])
  })

  it('si el countback los separó (claves distintas), 1 y 2 aunque el vs par sea igual', () => {
    const ordered = [mkTeam('a', 'A', -3, { claveEmpate: '0#0' }), mkTeam('b', 'B', -3, { claveEmpate: '0#1' })]
    const r = computeTeamTournamentResults(ordered, { a: [], b: [] }, 'neto', 'scramble')
    expect(r!.teamPodium!.map((t) => t.etiqueta)).toEqual(['1', '2'])
  })

  it('modo gross usa el vs-par gross', () => {
    const ordered = [mkTeam('a', 'A', -5, { overUnderGross: 3 })]
    const r = computeTeamTournamentResults(ordered, { a: [] }, 'gross', 'scramble')
    expect(r!.teamPodium![0].score).toBe('+3')
  })

  it('formato stableford: score en puntos', () => {
    const ordered = [mkTeam('a', 'A', 0, { totalStableford: 40 }), mkTeam('b', 'B', 0, { totalStableford: 38 })]
    const r = computeTeamTournamentResults(ordered, { a: [], b: [] }, 'neto', 'stableford')
    expect(r!.teamPodium![0].score).toBe('40 pts')
  })

  it('devuelve null si ningún equipo jugó', () => {
    const ordered = [mkTeam('a', 'A', -2, { holesPlayed: 0 })]
    expect(computeTeamTournamentResults(ordered, { a: [] }, 'neto', 'scramble')).toBeNull()
  })
})

describe('podioIndividual — lugar de la tabla y corte por lugar', () => {
  it('con 1, 2, T3, T3, 5 el top 3 trae a los dos T3', () => {
    const players = [
      mk('A', -4, 68, { claveEmpate: '0#0' }), mk('B', -2, 70, { claveEmpate: '1#0' }),
      mk('C', 0, 72, { claveEmpate: '2#0' }), mk('D', 0, 72, { claveEmpate: '2#0' }),
      mk('E', 3, 75, { claveEmpate: '3#0' }),
    ]
    expect(podioIndividual(players, 3, false)).toEqual([
      { pos: 1, etiqueta: '1', name: 'A', score: '-4' },
      { pos: 2, etiqueta: '2', name: 'B', score: '-2' },
      { pos: 3, etiqueta: 'T3', name: 'C', score: 'E' },
      { pos: 3, etiqueta: 'T3', name: 'D', score: 'E' },
    ])
  })
  it('las filas sin clave de empate (no jugaron) no tienen lugar y no entran', () => {
    const players = [mk('A', -1, 71, { claveEmpate: '0#0' }), mk('B', 0, 0, { claveEmpate: null, holes: 0 })]
    expect(podioIndividual(players, 3, false).map((p) => p.name)).toEqual(['A'])
  })
})

describe('podioDelTorneo — de equipos o individual, nunca mezclado', () => {
  const players = [mk('A', -1, 71, { claveEmpate: '0#0' })]
  it('sin tabla de equipos: el podio individual', () => {
    const args = { equipos: null, modo: 'gross' as const, formato: 'stroke_play' as const, players, rankingPorPuntos: false }
    expect(podioDelTorneo(args, 3)).toEqual(podioIndividual(players, 3, false))
  })
  it('con tabla de equipos: el de equipos aunque haya filas individuales, y vacío si no hay equipos (nunca individual)', () => {
    const ordenados: TeamStandingForPodium[] = [{ teamId: 'a', teamNombre: 'A', overUnderNeto: -3, overUnderGross: 0, totalStableford: 0, holesPlayed: 9, claveEmpate: '0#0' }]
    const conEquipos = { ordenados, memberNames: { a: ['Ana', 'Bea'] } }
    const args = { equipos: conEquipos, modo: 'neto' as const, formato: 'scramble' as const, players, rankingPorPuntos: false }
    expect(podioDelTorneo(args, 3)).toEqual(buildTeamPodium(ordenados, conEquipos.memberNames, 'neto', 'scramble', 3)
      .map((t) => ({ pos: t.pos, etiqueta: t.etiqueta, name: t.name, score: t.score })))
    expect(podioDelTorneo({ ...args, equipos: { ordenados: [], memberNames: {} } }, 3)).toEqual([])
  })
})

describe('computeTournamentResults — Stableford: el podio Gross y Neto es por PUNTOS', () => {
  // Las vistas de un Stableford llegan ordenadas por puntos (`rankingsDeLasVistas`) y `total` son esos puntos.
  it('el score de cada lugar son los puntos de su vista, no los golpes', () => {
    const gross = [mk('A', 8, 14), mk('B', 4, 13)]
    const neto = [mk('C', 9, 14), mk('A', 8, 14)]
    const r = computeTournamentResults(gross, neto, 12, null, { porPuntos: true })!
    expect(r.porPuntos).toBe(true)
    expect(r.gross[0]).toEqual({ name: 'A', score: 8, etiqueta: '1' })
    expect(r.gross[1]).toEqual({ name: 'B', score: 4, etiqueta: '2' })
    expect(r.neto[0]).toEqual({ name: 'C', score: 9, etiqueta: '1' })
    expect(r.neto[1]).toEqual({ name: 'A', score: 8, etiqueta: '2' })
    // El promedio del campo sigue en golpes brutos.
    expect(r.avgField).toBe(13.5)
  })

  it('por golpes (sin la opción) no dice porPuntos', () => {
    expect(computeTournamentResults([mk('A', 0, 72)], [mk('A', 0, 72)], 72, null)!.porPuntos).toBeFalsy()
  })
})
