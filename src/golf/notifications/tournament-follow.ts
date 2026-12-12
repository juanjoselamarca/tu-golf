// Notifications of a followed tournament, player or team: one persistent notification per target, replaced silently on
// every closed hole and closed with the final result. Tags must match public/sw.js.
//
// Pure: it receives the rows already ranked by the live board (positions with ties included), so the notification says
// exactly what the board says.

import { isTeamFormat, seJuegaComoCopa } from '@/golf/formats'
import { formatThru, THRU_LABEL } from '@/golf/leaderboard/thru'
import { formatScoreDelRanking } from '@/golf/leaderboard/formato-score'
import { formatVsPar } from '@/golf/share/vs-par'
import { lastName, SPECTATOR_COPY } from './spectator'

export const TAG_TOURNAMENT_PREFIX = 'golfers-torneo-'
export const TAG_FOLLOWED_PLAYER_PREFIX = 'golfers-jugador-'
export const TAG_FOLLOWED_TEAM_PREFIX = 'golfers-equipo-'

export function tournamentTag(slug: string): string {
  return `${TAG_TOURNAMENT_PREFIX}${slug}`
}

export function playerTag(playerId: string): string {
  return `${TAG_FOLLOWED_PLAYER_PREFIX}${playerId}`
}

export function teamTag(groupId: string): string {
  return `${TAG_FOLLOWED_TEAM_PREFIX}${groupId}`
}

/** What a follow points at, as the API takes it and the notification carries it (`data.follow`). */
export interface TournamentFollowRef {
  slug: string
  playerId?: string
  groupId?: string
}

export function followTag(ref: TournamentFollowRef): string {
  if (ref.playerId) return playerTag(ref.playerId)
  if (ref.groupId) return teamTag(ref.groupId)
  return tournamentTag(ref.slug)
}

export type FollowTable = 'individual' | 'teams' | 'cup'
export type FollowScope = 'tournament' | 'player' | 'team'

/** Same branching as the live page (`LiveView`): the table the board shows; null = a board no notification tells. */
export function followTable(format: string | null | undefined, cup: boolean): FollowTable | null {
  const key = format || 'stroke_play'
  if (isTeamFormat(key)) return 'teams'
  if (key === 'match_play') return cup ? 'cup' : null
  return 'individual'
}

const SCOPES_BY_TABLE: Record<FollowTable, readonly FollowScope[]> = {
  individual: ['tournament', 'player'],
  teams: ['tournament', 'team'],
  cup: ['tournament'],
}

/** What can be followed in a tournament: the API accepts exactly this and the follow buttons offer exactly this. */
export function followScopes(format: string | null | undefined, cup: boolean): readonly FollowScope[] {
  const table = followTable(format, cup)
  return table ? SCOPES_BY_TABLE[table] : []
}

/**
 * What a tournament lets follow, for the API and the live board alike. Only one played on group cards is ever told: the
 * fan-out runs when a group card closes a hole. Match play publishes its full net (LB-5), so every viewer sees the cup.
 */
export function tournamentFollowScopes(format: string | null | undefined, playedOnGroupCards: boolean): readonly FollowScope[] {
  if (!playedOnGroupCards) return []
  return followScopes(format, seJuegaComoCopa({ formato: format, caminoRondaLibre: true, netoVisible: true }))
}

/** The board offers to follow `scope` only while the tournament is live and the board says it can be followed. */
export function canFollowNow(t: { live: boolean; follow?: readonly FollowScope[] }, scope: FollowScope): boolean {
  return t.live && !!t.follow?.includes(scope)
}

/** A group is followed as a team only when its card is one team: best ball with two pairs in a card is two teams. */
export function isFollowableTeamCard(teamRows: number): boolean {
  return teamRows === 1
}

/** Rows of the tournament notification: the leader and who follows, up to this many. */
export const MAX_LEADERS_IN_BODY = 3

export interface FollowedRow {
  name: string
  /** Position in the competition ("1", "T2"); null = no position (has not started). */
  position: string | null
  /** vs par, or Stableford points when the board ranks by points. */
  score: number
  /** Strokes of the board's mode (net in a net board); absent when the board ranks by points. */
  strokes?: number
  thru: number
}

export interface FollowedTournament {
  slug: string
  name: string
  totalHoles: number
  /** The board ranks by Stableford points. */
  byPoints: boolean
  finished: boolean
}

export interface FollowNotification {
  title: string
  body: string
  tag: string
  url: string
  finished: boolean
}

export function tournamentLiveUrl(slug: string): string {
  return `/torneo/${slug}/en-vivo`
}

function finalTitle(name: string): string {
  return `${SPECTATOR_COPY.finalResult} · ${name}`
}

function notification(t: FollowedTournament, tag: string, title: string, body: string): FollowNotification {
  return { title, body, tag, url: tournamentLiveUrl(t.slug), finished: t.finished }
}

/** Leader and top 3 of the board, in its order: "1 Lamarca -3 | T2 González -1 | T2 Silva -1". Teams keep their full name. */
export function buildTournamentNotification(
  t: FollowedTournament,
  rows: readonly FollowedRow[],
  { teams = false }: { teams?: boolean } = {},
): FollowNotification {
  const leaders = rows.filter((r) => r.position != null).slice(0, MAX_LEADERS_IN_BODY)
  const body = leaders.length === 0
    ? SPECTATOR_COPY.noScoresYet
    : leaders.map((r) => `${r.position} ${teams ? r.name : lastName(r.name)} ${formatScoreDelRanking(r.score, t.byPoints)}`).join(' | ')
  return notification(t, tournamentTag(t.slug), t.finished ? finalTitle(t.name) : t.name, body)
}

/**
 * The cup: in play, the score if every match ended as it stands; finished, the official one. `finalHeadline` is the
 * headline of a decided cup ("Senior gana la copa 4 a 3"); a cup that ends undecided says "Resultado final" with the score.
 */
export function buildCupNotification(t: FollowedTournament, cup: { score: string; finalHeadline: string | null }): FollowNotification {
  const tag = tournamentTag(t.slug)
  if (t.finished && cup.finalHeadline) return notification(t, tag, cup.finalHeadline, t.name)
  return notification(t, tag, t.finished ? finalTitle(t.name) : t.name, cup.score)
}

/** "T3 · -2 (70) · Thru 12" · Stableford "T3 · 36 pts · Thru 12" · not started "Por comenzar". */
function rowLine(t: FollowedTournament, row: FollowedRow): string {
  if (row.thru <= 0) return SPECTATOR_COPY.notStarted
  const score = t.byPoints
    ? formatScoreDelRanking(row.score, true, { conUnidad: true })
    : `${formatVsPar(row.score)}${row.strokes != null ? ` (${row.strokes})` : ''}`
  return [row.position, score, `${THRU_LABEL} ${formatThru(row.thru, t.totalHoles)}`].filter(Boolean).join(' · ')
}

function rowTitle(t: FollowedTournament, rowName: string): string {
  return t.finished ? `${SPECTATOR_COPY.finalResult} · ${rowName}` : `${rowName} · ${t.name}`
}

export function buildPlayerNotification(t: FollowedTournament, playerId: string, row: FollowedRow): FollowNotification {
  return notification(t, playerTag(playerId), rowTitle(t, row.name), rowLine(t, row))
}

export function buildTeamNotification(t: FollowedTournament, groupId: string, row: FollowedRow): FollowNotification {
  return notification(t, teamTag(groupId), rowTitle(t, row.name), rowLine(t, row))
}
