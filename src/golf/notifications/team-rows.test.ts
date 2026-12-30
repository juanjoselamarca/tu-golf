import { describe, it, expect } from 'vitest'
import { buildTeamRows, type TeamHole } from './team-rows'

const holes9: TeamHole[] = [4, 4, 3, 4, 5, 4, 3, 4, 5].map((par, i) => ({ numero: i + 1, par, stroke_index: i + 1 }))
const team = (id: string, nombre: string, scores: Record<string, number>, hcp: number | null = 0, origen?: 'club') =>
  ({ id, nombre, handicap_equipo: hcp, handicap_equipo_juego: hcp, jugadorIds: [], scores, ...(origen ? { handicap_origen: origen } : {}) })

describe('buildTeamRows: the score of a scramble or foursome lives in ronda_equipos', () => {
  it('each team has its own thru, and its place is the one of the table', () => {
    const rows = buildTeamRows({
      equipos: [team('a', 'Los Tigres', { '1': 4, '2': 5, '3': 2 }), team('b', 'Las Águilas', { '1': 5, '2': 5 }), team('c', 'Los Cóndores', {})],
      holes: holes9, formato: 'scramble', modo: 'gross',
    })
    expect(rows).toEqual([
      { id: 'a', name: 'Los Tigres', position: '1', thru: 3, gross: { strokes: 11, vsPar: 0 }, netVsPar: null, missingHandicap: false },
      { id: 'b', name: 'Las Águilas', position: '2', thru: 2, gross: { strokes: 10, vsPar: 2 }, netVsPar: null, missingHandicap: false },
      { id: 'c', name: 'Los Cóndores', position: null, thru: 0, gross: { strokes: 0, vsPar: 0 }, netVsPar: null, missingHandicap: false },
    ])
  })

  it('in a net round the net orders, not the gross', () => {
    const rows = buildTeamRows({
      equipos: [team('a', 'Los Tigres', { '1': 4, '2': 4 }, 0), team('b', 'Las Águilas', { '1': 4, '2': 5 }, 9)],
      holes: holes9, formato: 'scramble', modo: 'neto',
    })
    expect(rows.map((r) => [r.name, r.position, r.netVsPar, r.gross.vsPar])).toEqual([['Las Águilas', '1', -1, 1], ['Los Tigres', '2', 0, 0]])
  })

  it('same score, same place', () => {
    const rows = buildTeamRows({
      equipos: [team('a', 'Los Tigres', { '1': 4 }), team('b', 'Las Águilas', { '1': 4 })], holes: holes9, formato: 'foursome', modo: 'gross',
    })
    expect(rows.map((r) => r.position)).toEqual(['T1', 'T1'])
  })

  it('a single team plays against par: no place', () => {
    expect(buildTeamRows({ equipos: [team('a', 'Los Tigres', { '1': 3 })], holes: holes9, formato: 'scramble', modo: 'gross' })[0])
      .toMatchObject({ position: null, gross: { strokes: 3, vsPar: -1 } })
  })

  it('a back nine counts holes 10 to 18 of the team', () => {
    const back9 = holes9.map((h) => ({ ...h, numero: h.numero + 9 }))
    expect(buildTeamRows({ equipos: [team('a', 'Los Tigres', { '10': 4, '11': 5, '12': 2, '1': 9 })], holes: back9, formato: 'scramble', modo: 'gross' })[0])
      .toMatchObject({ thru: 3, gross: { strokes: 11, vsPar: 0 } })
  })

  it('a club team without its handicap has no net', () => {
    const rows = buildTeamRows({
      equipos: [team('a', 'Los Tigres', { '1': 4 }, null, 'club'), team('b', 'Las Águilas', { '1': 5 }, 9, 'club')],
      holes: holes9, formato: 'scramble', modo: 'neto',
    })
    expect(Object.fromEntries(rows.map((r) => [r.id, r.netVsPar]))).toEqual({ a: null, b: 0 })
  })

  it('a 9-hole cup mid-round takes each stroke only when its hole is played, like the table of the tournament', () => {
    const rowOf = (scores: Record<string, number>, hcp: number) =>
      buildTeamRows({ equipos: [team('a', 'Los Tigres', scores, hcp)], holes: holes9, formato: 'scramble', modo: 'neto' })[0]
    // Receives 6 (holes 1 to 6), played 4 of them at par: 4 strokes taken, not 6.
    expect(rowOf({ '1': 4, '2': 4, '3': 3, '4': 4 }, 6).netVsPar).toBe(-4)
  })
})
