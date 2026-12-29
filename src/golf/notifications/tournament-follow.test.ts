import { describe, it, expect } from 'vitest'
import {
  buildCupNotification, buildMatchNotification, buildPlayerNotification, buildTeamNotification, buildTeamsTournamentFinal, buildTournamentNotification,
  buildTournamentTeamNotification, canFollowNow, followScopes, followTable, tournamentFollowScopes,
  followTag, isFollowableTeamCard, playerTag, teamTag, tournamentPartTag, tournamentTag,
  TAG_FOLLOWED_PLAYER_PREFIX, TAG_FOLLOWED_TEAM_PREFIX, TAG_TOURNAMENT_PREFIX, type FollowedRow, type FollowedTournament,
} from './tournament-follow'
import { SPECTATOR_COPY } from './spectator'
import type { TeamRow } from './team-notification'

const T: FollowedTournament = { slug: 'lb-open', name: 'LB Open', totalHoles: 18, byPoints: false, finished: false }
const row = (name: string, position: string | null, score: number, thru: number, strokes?: number): FollowedRow =>
  ({ name, position, score, thru, ...(strokes != null ? { strokes } : {}) })

describe('jugador sin hándicap en un torneo neto', () => {
  it('dice su gross, sin posición ni «vs par» neto', () => {
    expect(buildPlayerNotification(T, 'p1', { ...row('Beto Soto', null, 0, 12, 50), onlyGross: true }).body).toBe('50 gross · Thru 12')
  })
})

describe('tags', () => {
  it('one tag per target, with the prefixes the service worker knows', () => {
    expect(tournamentTag('lb-open')).toBe(`${TAG_TOURNAMENT_PREFIX}lb-open`)
    expect(playerTag('p1')).toBe(`${TAG_FOLLOWED_PLAYER_PREFIX}p1`)
    expect(teamTag('g1')).toBe(`${TAG_FOLLOWED_TEAM_PREFIX}g1`)
    expect(tournamentPartTag('lb-open', 'g1')).toBe('golfers-torneo-lb-open/g1')
    expect(TAG_TOURNAMENT_PREFIX).toBe('golfers-torneo-')
    expect(TAG_FOLLOWED_PLAYER_PREFIX).toBe('golfers-jugador-')
    expect(TAG_FOLLOWED_TEAM_PREFIX).toBe('golfers-equipo-')
  })

  it('the tag of a follow is the one of its target', () => {
    expect(followTag({ slug: 'lb-open' })).toBe(tournamentTag('lb-open'))
    expect(followTag({ slug: 'lb-open', playerId: 'p1' })).toBe(playerTag('p1'))
    expect(followTag({ slug: 'lb-open', groupId: 'g1' })).toBe(teamTag('g1'))
  })
})

describe('what can be followed', () => {
  it('individual formats: the tournament and a player', () => {
    for (const format of ['stroke_play', 'stableford', null, '']) {
      expect(followTable(format, false)).toBe('individual')
      expect(followScopes(format, false)).toEqual(['tournament', 'player'])
    }
  })

  it('team formats: the tournament and a team, never a player', () => {
    for (const format of ['best_ball', 'scramble', 'foursome']) {
      expect(followTable(format, false)).toBe('teams')
      expect(followScopes(format, false)).toEqual(['tournament', 'team'])
    }
  })

  it('a cup: only the tournament; match play without a cup: nothing', () => {
    expect(followTable('match_play', true)).toBe('cup')
    expect(followScopes('match_play', true)).toEqual(['tournament'])
    expect(followTable('match_play', false)).toBeNull()
    expect(followScopes('match_play', false)).toEqual([])
  })

  it('a tournament: what its board tells, and only when it plays on group cards (the fan-out runs from them)', () => {
    expect(tournamentFollowScopes('stroke_play', true)).toEqual(['tournament', 'player'])
    expect(tournamentFollowScopes('scramble', true)).toEqual(['tournament', 'team'])
    expect(tournamentFollowScopes('match_play', true)).toEqual(['tournament'])
    for (const format of ['stroke_play', 'scramble', 'match_play']) expect(tournamentFollowScopes(format, false)).toEqual([])
  })

  it('the board offers a follow only while live and only for what the board says', () => {
    expect(canFollowNow({ live: true, follow: ['tournament', 'team'] }, 'team')).toBe(true)
    expect(canFollowNow({ live: true, follow: ['tournament', 'team'] }, 'player')).toBe(false)
    expect(canFollowNow({ live: false, follow: ['tournament', 'team'] }, 'tournament')).toBe(false)
    expect(canFollowNow({ live: true }, 'tournament')).toBe(false)
  })

  it('a group is a team only when its card has one team row', () => {
    expect(isFollowableTeamCard(1)).toBe(true)
    expect(isFollowableTeamCard(0)).toBe(false)
    expect(isFollowableTeamCard(2)).toBe(false)
  })
})

describe('buildTournamentNotification', () => {
  it('leader and top 3 in board order, with the tie labels of the board', () => {
    const n = buildTournamentNotification(T, [
      row('Juan José Lamarca', '1', -3, 9), row('Pedro González', 'T2', -1, 8), row('Ana Silva', 'T2', -1, 9), row('Luis Rojas', '4', 0, 9),
    ])
    expect(n.title).toBe('LB Open')
    expect(n.body).toBe('1 Lamarca -3 | T2 González -1 | T2 Silva -1')
    expect(n.tag).toBe('golfers-torneo-lb-open')
    expect(n.url).toBe('/torneo/lb-open/en-vivo')
    expect(n.finished).toBe(false)
  })

  it('rows without a position (have not started) are not leaders', () => {
    const n = buildTournamentNotification(T, [row('Juan José Lamarca', '1', 0, 1), row('Pedro González', null, 0, 0)])
    expect(n.body).toBe('1 Lamarca E')
  })

  it('nobody has played: says so, never "E"', () => {
    const n = buildTournamentNotification(T, [row('Juan José Lamarca', null, 0, 0)])
    expect(n.body).toBe(SPECTATOR_COPY.noScoresYet)
  })

  it('final result: says it in the title', () => {
    const n = buildTournamentNotification({ ...T, finished: true }, [row('Juan José Lamarca', '1', -3, 18)])
    expect(n.title).toBe('Resultado final · LB Open')
    expect(n.finished).toBe(true)
  })

  it('Stableford: points without a sign', () => {
    const n = buildTournamentNotification({ ...T, byPoints: true }, [row('Juan José Lamarca', '1', 36, 18)])
    expect(n.body).toBe('1 Lamarca 36')
  })
})

describe('buildCupNotification', () => {
  it('decided: the headline of the cup is the title', () => {
    const n = buildCupNotification({ ...T, finished: true }, { score: 'Senior 4 – Junior 3', finalHeadline: 'Senior gana la copa 4 a 3' })
    expect(n).toMatchObject({ title: 'Senior gana la copa 4 a 3', body: 'LB Open', finished: true })
  })

  it('finished undecided: "Resultado final" with the official score', () => {
    const n = buildCupNotification({ ...T, finished: true }, { score: 'Senior 3 – Junior 2', finalHeadline: null })
    expect(n).toMatchObject({ title: 'Resultado final · LB Open', body: 'Senior 3 – Junior 2', tag: 'golfers-torneo-lb-open', finished: true })
  })

  it('finished without score: only that it ended', () => {
    const n = buildCupNotification({ ...T, finished: true }, { score: null, finalHeadline: null })
    expect(n).toMatchObject({ title: 'Resultado final', body: 'LB Open', tag: 'golfers-torneo-lb-open', finished: true })
  })
})

describe('buildMatchNotification', () => {
  const match = { groupId: 'g1', name: 'Match 1', text: 'Pérez 2 UP', over: false, holes: { played: 4, total: 18 } }
  const over = { ...match, text: 'Pérez le ganó 3&2 a Ross', over: true, holes: { played: 16, total: 18 } }

  it('in play: the match and its holes, and how it stands; the score of the cup waits for its result', () => {
    expect(buildMatchNotification(T, match, 'Junior 2 – Senior 0')).toEqual({
      title: 'Match 1 · Thru 4', body: 'Pérez 2 UP', tag: tournamentPartTag('lb-open', 'g1'), url: '/torneo/lb-open/en-vivo', finished: false,
    })
  })

  it('over, with the tournament still in play: its result with the score of the cup', () => {
    expect(buildMatchNotification(T, over, 'Junior 2 – Senior 0')).toMatchObject({
      title: 'Pérez le ganó 3&2 a Ross', body: 'Junior 2 – Senior 0', tag: tournamentPartTag('lb-open', 'g1'), finished: true,
    })
    expect(buildMatchNotification(T, over, null).body).toBe('LB Open')
  })
})

describe('buildPlayerNotification', () => {
  it('position, vs par, strokes and Thru', () => {
    const n = buildPlayerNotification(T, 'p1', row('Juan José Lamarca', 'T3', -2, 12, 46))
    expect(n).toMatchObject({ title: 'Juan José Lamarca · LB Open', body: 'Pos T3 · -2 (46) · Thru 12', tag: 'golfers-jugador-p1' })
  })

  it('not started: "Por comenzar"', () => {
    expect(buildPlayerNotification(T, 'p1', row('Juan José Lamarca', null, 0, 0)).body).toBe(SPECTATOR_COPY.notStarted)
  })

  it('final: Thru F and the result in the title', () => {
    const n = buildPlayerNotification({ ...T, finished: true }, 'p1', row('Juan José Lamarca', '1', -3, 18, 69))
    expect(n).toMatchObject({ title: 'Resultado final · Juan José Lamarca', body: 'Pos 1 · -3 (69) · Thru F', finished: true })
  })

  it('Stableford: points with their unit', () => {
    expect(buildPlayerNotification({ ...T, byPoints: true }, 'p1', row('Juan José Lamarca', '2', 20, 9)).body).toBe('Pos 2 · 20 pts · Thru 9')
  })
})

describe('a team format: one notification per team', () => {
  const team = (over: Partial<TeamRow> = {}): TeamRow =>
    ({ id: 'eq-1', name: 'Los Tigres', position: 'T1', thru: 10, gross: { strokes: 36, vsPar: -4 }, netVsPar: null, ...over })

  it('a follower of the tournament gets each team under the tag of the tournament', () => {
    expect(buildTournamentTeamNotification(T, team())).toEqual({
      title: 'Los Tigres · Thru 10', body: 'Pos T1 · -4 (36)', tag: 'golfers-torneo-lb-open/eq-1', url: '/torneo/lb-open/en-vivo', finished: false,
    })
  })

  it('a follower of one team gets the same text, under the tag of the team', () => {
    expect(buildTeamNotification(T, 'g1', team({ netVsPar: -6 }))).toMatchObject({
      title: 'Los Tigres · Thru 10', body: 'Pos T1 · -6 neto (36 gross)', tag: 'golfers-equipo-g1', finished: false,
    })
    expect(buildTeamNotification(T, 'g1', team({ position: null, thru: 0 })).body).toBe(SPECTATOR_COPY.notStarted)
  })

  it('the final of the tournament is one, with who won; the final of a followed team is its own', () => {
    const over = { ...T, finished: true }
    const rows = [team({ position: '1', thru: 18, gross: { strokes: 64, vsPar: -8 } }), team({ id: 'eq-2', name: 'Las Águilas', position: '2', thru: 18 })]
    expect(buildTeamsTournamentFinal(over, rows)).toMatchObject({
      title: 'Resultado final · LB Open', body: 'Los Tigres · -8 (64)', tag: 'golfers-torneo-lb-open', finished: true,
    })
    expect(buildTeamNotification(over, 'g1', rows[0])).toMatchObject({ title: 'Resultado final · Los Tigres', body: 'Pos 1 · -8 (64)', finished: true })
    expect(buildTeamsTournamentFinal(over, []).body).toBe(SPECTATOR_COPY.noScoresYet)
  })
})
