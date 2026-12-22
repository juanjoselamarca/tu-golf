import { describe, it, expect } from 'vitest'
import { teamLine, teamTitle, winnersLine, type TeamRow } from './team-notification'

const row = (over: Partial<TeamRow> = {}): TeamRow =>
  ({ id: 'a', name: 'Los Tigres', position: 'T2', thru: 5, gross: { strokes: 19, vsPar: -1 }, netVsPar: -3, ...over })

describe('the notification of a team', () => {
  it('says the whole name and its own thru', () => {
    expect(teamTitle(row(), 18)).toBe('Los Tigres · Thru 5')
    expect(teamTitle(row({ thru: 9 }), 9)).toBe('Los Tigres · Thru F')
  })

  it('net: place, net vs par and the strokes it made', () => {
    expect(teamLine(row())).toBe('Pos T2 · -3 neto (19 gross)')
    expect(teamLine(row({ netVsPar: 0 }))).toBe('Pos T2 · E neto (19 gross)')
  })

  it('gross: place, vs par and strokes', () => {
    expect(teamLine(row({ netVsPar: null }))).toBe('Pos T2 · -1 (19)')
  })

  it('a gross in a net competition says it is gross', () => {
    expect(teamLine(row({ netVsPar: null, netHidden: true }))).toBe('Pos T2 · Gross -1 (19)')
    expect(teamLine(row({ netVsPar: null, missingHandicap: true }))).toBe('Pos T2 · Gross -1 (19)')
  })

  it('without a place it says only the score', () => {
    expect(teamLine(row({ position: null, netVsPar: null }))).toBe('-1 (19)')
  })
})

describe('winnersLine', () => {
  const second = row({ id: 'b', name: 'Las Águilas', position: '2', netVsPar: 1 })

  it('one winner, with its score', () => {
    expect(winnersLine([row({ position: '1', netVsPar: -8, gross: { strokes: 54, vsPar: -2 } }), second])).toBe('Los Tigres · -8 neto (54 gross)')
  })

  it('a tie names them all, without the strokes of one', () => {
    expect(winnersLine([row({ position: 'T1' }), { ...second, position: 'T1', netVsPar: -3 }])).toBe('Los Tigres y Las Águilas · -3 neto')
    expect(winnersLine([row({ position: 'T1', netVsPar: null }), { ...second, position: 'T1', netVsPar: null }])).toBe('Los Tigres y Las Águilas · -1')
  })

  it('the only team of the round has no place and is still told', () => {
    expect(winnersLine([row({ position: null, netVsPar: null })])).toBe('Los Tigres · -1 (19)')
  })

  it('a net round with a team without its handicap: nobody is named', () => {
    expect(winnersLine([row({ position: '1' }), { ...second, netVsPar: null, missingHandicap: true }])).toBe('Sin ganador neto (falta un hándicap)')
  })

  it('with the net hidden the first place is the one of the gross table, and it says so', () => {
    const hidden = (over: Partial<TeamRow>) => row({ netVsPar: null, netHidden: true, ...over })
    expect(winnersLine([hidden({ position: '1' }), hidden({ id: 'b', position: '2' })])).toBe('Clasificación gross: Los Tigres · -1 (19)')
    expect(winnersLine([hidden({ position: 'T1' }), hidden({ id: 'b', name: 'Las Águilas', position: 'T1' })]))
      .toBe('Clasificación gross: Los Tigres y Las Águilas · -1')
  })

  it('nobody scored: nothing to tell', () => {
    expect(winnersLine([row({ position: null, thru: 0 })])).toBeNull()
    expect(winnersLine([])).toBeNull()
  })
})
