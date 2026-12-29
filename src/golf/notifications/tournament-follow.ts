// Notifications of a followed tournament, player or team: one persistent notification per target (in a cup, one per
// match; in a team format, one per team), replaced silently on every closed hole and closed with the final result. Tags
// must match public/sw.js.
//
// Pure: it receives the rows already ranked by the live board (positions with ties included), so the notification says
// exactly what the board says.

import { isTeamFormat, seJuegaComoCopa } from '@/golf/formats'
import { formatThru, THRU_LABEL } from '@/golf/leaderboard/thru'
import { formatScoreDelRanking } from '@/golf/leaderboard/formato-score'
import { formatVsPar } from '@/golf/share/vs-par'
import { finalTitle, lastName, SPECTATOR_COPY } from './spectator'
import { placeLabel, teamLine, teamTitle, winnersLine, type TeamRow } from './team-notification'

export const TAG_TOURNAMENT_PREFIX = 'golfers-torneo-'
export const TAG_FOLLOWED_PLAYER_PREFIX = 'golfers-jugador-'
export const TAG_FOLLOWED_TEAM_PREFIX = 'golfers-equipo-'

export function tournamentTag(slug: string): string {
  return `${TAG_TOURNAMENT_PREFIX}${slug}`
}

/** A match or a team of the tournament. A slug never carries a "/": the service worker finds them all by what is before it. */
export function tournamentPartTag(slug: string, id: string): string {
  return `${tournamentTag(slug)}/${id}`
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
  /** No handicap in a net board: `strokes` are gross and there is no position, points or net to tell. */
  onlyGross?: true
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
  /** The final of a cup: the titles of the match results that stand. One corrected after it was sent is taken out. */
  results?: readonly string[]
}

export function tournamentLiveUrl(slug: string): string {
  return `/torneo/${slug}/en-vivo`
}

function notification(t: FollowedTournament, tag: string, title: string, body: string): FollowNotification {
  return { title, body, tag, url: tournamentLiveUrl(t.slug), finished: t.finished }
}

/** Leader and top 3 of the board, in its order: "1 Lamarca -3 | T2 González -1 | T2 Silva -1". */
export function buildTournamentNotification(t: FollowedTournament, rows: readonly FollowedRow[]): FollowNotification {
  const leaders = rows.filter((r) => r.position != null).slice(0, MAX_LEADERS_IN_BODY)
  const body = leaders.length === 0
    ? SPECTATOR_COPY.noScoresYet
    : leaders.map((r) => `${r.position} ${lastName(r.name)} ${formatScoreDelRanking(r.score, t.byPoints)}`).join(' | ')
  return notification(t, tournamentTag(t.slug), t.finished ? finalTitle(t.name) : t.name, body)
}

/**
 * A team of the tournament that closed a hole. Never `finished`, not even when it ends its card: only the final of the
 * tournament closes it, and takes out the ones of every team.
 */
export function buildTournamentTeamNotification(t: FollowedTournament, team: TeamRow): FollowNotification {
  return { ...notification(t, tournamentPartTag(t.slug, team.id), teamTitle(team, t.totalHoles), teamLine(team)), finished: false }
}

/** The final of a team tournament: a single notification with who won. */
export function buildTeamsTournamentFinal(t: FollowedTournament, teams: readonly TeamRow[]): FollowNotification {
  return notification(t, tournamentTag(t.slug), finalTitle(t.name), winnersLine(teams) ?? SPECTATOR_COPY.noScoresYet)
}

/**
 * The final of the cup. `finalHeadline` is the headline of a decided cup ("Senior gana la copa 4 a 3"); a cup that ends
 * undecided says "Resultado final" with the official score, and without score only that it ended: it always comes, because
 * it is what takes out the matches left in play.
 */
export function buildCupNotification(t: FollowedTournament, cup: { score: string | null; finalHeadline: string | null }): FollowNotification {
  return !cup.finalHeadline && cup.score
    ? notification(t, tournamentTag(t.slug), finalTitle(t.name), cup.score)
    : notification(t, tournamentTag(t.slug), cup.finalHeadline ?? SPECTATOR_COPY.finalResult, t.name)
}

/**
 * A match of the cup in play: how it stands ("Match 1 · Thru 4", "Pérez 2 UP"); once over, its result with the score of
 * the cup ("Pérez le ganó 3&2 a Ross", "Senior 4 – Junior 2"), or the tournament's name when the cup has no score.
 */
export function buildMatchNotification(
  t: FollowedTournament,
  match: { groupId: string; name: string; text: string; over: boolean; holes: { played: number; total: number } },
  cupScore: string | null,
): FollowNotification {
  const { groupId, name, text, over, holes } = match
  const [title, body] = over ? [text, cupScore ?? t.name] : [`${name} · ${THRU_LABEL} ${formatThru(holes.played, holes.total)}`, text]
  return { ...notification(t, tournamentPartTag(t.slug, groupId), title, body), finished: over }
}

/** "Pos T3 · -2 (70) · Thru 12" · Stableford "Pos T3 · 36 pts · Thru 12" · not started "Por comenzar". */
function rowLine(t: FollowedTournament, row: FollowedRow): string {
  if (row.thru <= 0) return SPECTATOR_COPY.notStarted
  const score = row.onlyGross ? `${row.strokes} gross` : t.byPoints
    ? formatScoreDelRanking(row.score, true, { conUnidad: true })
    : `${formatVsPar(row.score)}${row.strokes != null ? ` (${row.strokes})` : ''}`
  return [placeLabel(row.position), score, `${THRU_LABEL} ${formatThru(row.thru, t.totalHoles)}`].filter(Boolean).join(' · ')
}

function rowTitle(t: FollowedTournament, rowName: string): string {
  return t.finished ? `${SPECTATOR_COPY.finalResult} · ${rowName}` : `${rowName} · ${t.name}`
}

export function buildPlayerNotification(t: FollowedTournament, playerId: string, row: FollowedRow): FollowNotification {
  return notification(t, playerTag(playerId), rowTitle(t, row.name), rowLine(t, row))
}

/** A followed team: the same text the followers of the whole tournament get. */
export function buildTeamNotification(t: FollowedTournament, groupId: string, team: TeamRow): FollowNotification {
  const title = t.finished ? finalTitle(team.name) : teamTitle(team, t.totalHoles)
  return notification(t, teamTag(groupId), title, team.thru > 0 ? teamLine(team) : SPECTATOR_COPY.notStarted)
}
