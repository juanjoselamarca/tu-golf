/**
 * src/lib/push/tournament-update.ts — the state of a followed tournament, player or team pushed to its followers: one
 * notification per target, replaced on every hole a group closes (`pushTournamentUpdate`) and closed with the result
 * when the tournament closes (`pushTournamentFinal`). A cup in play has one per match, that of the group that moved,
 * which ends with the result of the match; a team format, one per team that closed the hole. Each follower gets the board they would see on the live page:
 * a follow with a user, the signed-in view; a follow by device, the anonymous one.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  buildCupNotification, buildMatchNotification, buildPlayerNotification, buildTeamNotification, buildTeamsTournamentFinal,
  buildTournamentNotification, buildTournamentTeamNotification, followTable, isFollowableTeamCard, type FollowedRow, type FollowedTournament, type FollowNotification, type FollowTable,
  type TournamentFollowRef,
} from '@/golf/notifications/tournament-follow'
import type { TeamRow } from '@/golf/notifications/team-notification'
import { FINALIZADO_STATUSES } from '@/golf/tournament-live-status'
import { posicionesDeEquipos, posicionesDeJugadores } from '@/app/torneo/[slug]/en-vivo/posiciones-en-vivo'
import { avisoDelMatch, copaDefinida, marcadorDeLaCopaConNombres, titularDelMarcadorDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/copa-texto'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import { armarTorneoEnVivoParaRuta } from '@/lib/data/tournaments/en-vivo-servidor'
import { fetchTorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { fetchEquiposDeRondas } from '@/lib/data/ronda-libre'
import { captureError } from '@/lib/error-tracking'
import {
  deliverToSubscriptions, sendWebPush, TTL_ROUND_FINISHED_SECONDS, TTL_ROUND_UPDATE_SECONDS,
  type DeliveryResult, type PushSender,
} from './deliver'
import { deleteStaleSubscriptions } from './subscriptions'
import { fetchTournamentWatchers, removeTournamentWatchers, watcherTarget, type TournamentWatcherRow } from './tournament-watchers'
import { audienceOf, subscriptionsOfIdentities, watchersToRemove, type Audience, type WatcherSubscriptionRow } from './watchers'

export type TournamentPushResult =
  | { status: 'skipped'; reason: 'not_a_tournament_card' | 'no_watchers' | 'not_public' }
  | { status: 'sent'; sent: number; failed: number; transientFailed: number; cleaned: number }

interface TournamentGroup {
  id: string
  rondaId: string | null
  players: Array<{ playerId: string; jugadorRondaId: string | null }>
}

interface Target {
  target: string
  playerId: string | null
  groupId: string | null
  watchers: TournamentWatcherRow[]
}

/** Groups (= cards) of the tournament with the card of each player. */
async function fetchTournamentGroups(admin: SupabaseClient, tournamentId: string): Promise<TournamentGroup[]> {
  const { data, error } = await admin
    .from('tournament_groups')
    .select('id, ronda_libre_id, tournament_group_players(player_id, jugador_ronda_id)')
    .eq('tournament_id', tournamentId)
  if (error) throw new Error(`tournament_groups read: ${error.message}`)
  return ((data ?? []) as Array<{ id: string; ronda_libre_id: string | null; tournament_group_players: Array<{ player_id: string | null; jugador_ronda_id: string | null }> | null }>)
    .map((g) => ({
      id: g.id,
      rondaId: g.ronda_libre_id,
      players: (g.tournament_group_players ?? []).filter((p) => !!p.player_id).map((p) => ({ playerId: p.player_id as string, jugadorRondaId: p.jugador_ronda_id })),
    }))
}

function targetsOf(watchers: readonly TournamentWatcherRow[], tournamentId: string): Target[] {
  const byTarget = new Map<string, Target>()
  for (const w of watchers) {
    const target = watcherTarget(w, tournamentId)
    const entry = byTarget.get(target) ?? { target, playerId: w.player_id, groupId: w.group_id, watchers: [] }
    entry.watchers.push(w)
    byTarget.set(target, entry)
  }
  return [...byTarget.values()]
}

const FINAL_RETRY_DELAY_MS = 1000

const teamsUnread = (board: TorneoEnVivo | null) =>
  !!board?.equiposNoDisponibles && followTable(board.tournament.format, !!board.copa) === 'teams'

/**
 * The boards each audience sees. With a gross tournament both are the same (`vistaPublica` only hides handicaps, which
 * no notification shows): one board for both. An audience whose teams could not be read has no board: it hears nothing
 * and keeps following, instead of a final without scores. The final is read once more first: no later hole makes up for it.
 */
async function boardsFor(slug: string, audiences: ReadonlySet<Audience>, finished: boolean): Promise<Map<Audience, TorneoEnVivo> | null> {
  const boards = new Map<Audience, TorneoEnVivo>()
  for (const audience of (['user', 'device'] as const).filter((a) => audiences.has(a))) {
    const read = () => armarTorneoEnVivoParaRuta(slug, { visorConSesion: audience === 'user' })
    let board = await read()
    if (finished && teamsUnread(board)) {
      await new Promise((resolve) => setTimeout(resolve, FINAL_RETRY_DELAY_MS))
      // If it throws, the other audience still hears the final it could read.
      board = await read().catch((err: unknown) => {
        void captureError(err, { context: 'push.tournament-update.final-retry', level: 'warning', meta: { slug, audience } })
        return board
      })
    }
    if (!board) return null
    if (teamsUnread(board)) continue
    if (board.tournament.modoReal === 'gross') return new Map([...audiences].map((a) => [a, board]))
    boards.set(audience, board)
  }
  return boards
}

/** Individual rows travel in their own format (`vista.formatoFilas`); teams and cup, in the view's. */
function followedTournament(board: TorneoEnVivo, table: FollowTable | null, finished: boolean): FollowedTournament {
  const t = board.tournament
  const format = table === 'individual' ? t.vista.formatoFilas : t.vista.formato
  return { slug: t.slug, name: t.name, totalHoles: t.hole_count, byPoints: format === 'stableford', finished }
}

function playerRows(board: TorneoEnVivo, byPoints: boolean): Map<string, FollowedRow> {
  const positions = posicionesDeJugadores(board.players, byPoints)
  const neto = board.tournament.vista.modoFilas === 'neto'
  return new Map(board.players.map((p) => [p.id, {
    name: p.name,
    position: positions.get(p.id) ?? null,
    score: byPoints ? (p.points_total ?? 0) : p.vs_par,
    ...(neto && p.sin_indice
      ? { strokes: p.gross_total, onlyGross: true as const }
      : byPoints ? {} : { strokes: neto && p.net_total != null ? p.net_total : p.gross_total }),
    thru: p.thru,
  }]))
}

function teamRows(board: TorneoEnVivo): TeamRow[] {
  const positions = posicionesDeEquipos(board.teams)
  return board.teams.map((t) => ({
    id: t.id,
    name: t.name,
    position: positions.get(t.id) ?? null,
    thru: t.thru,
    gross: { strokes: t.gross_total ?? t.team_total, vsPar: t.gross_vs_par ?? t.vs_par },
    netVsPar: t.modo === 'neto' ? t.vs_par : null,
    netHidden: board.tournament.vista.soloBruto,
  }))
}

/** What closed a hole: the group of the card and, in a shared-ball card, which of its teams (absent = all of them). */
interface Moved {
  groupId: string | null
  teamIds?: readonly string[]
}

interface BoardContext {
  board: TorneoEnVivo
  groups: ReadonlyMap<string, TournamentGroup>
  /** Team rows (`ronda_equipos.id`) of each card. */
  teamsOfCard: ReadonlyMap<string, readonly string[]>
  /** null when the tournament closes. */
  moved: Moved | null
}

/** The teams of a group's card that are on the board. */
function teamsOfGroup({ groups, teamsOfCard }: BoardContext, rows: readonly TeamRow[], groupId: string | null): TeamRow[] {
  const rondaId = groupId ? groups.get(groupId)?.rondaId : null
  const ids = rondaId ? teamsOfCard.get(rondaId) ?? [] : []
  return rows.filter((r) => ids.includes(r.id))
}

/** The final of a team tournament, or the teams that moved while it is in play. */
function teamTournamentNotifications(t: FollowedTournament, ctx: BoardContext): FollowNotification[] {
  const rows = teamRows(ctx.board)
  if (t.finished) return [buildTeamsTournamentFinal(t, rows)]
  const teamIds = ctx.moved?.teamIds
  const moved = teamIds ? rows.filter((r) => teamIds.includes(r.id)) : teamsOfGroup(ctx, rows, ctx.moved?.groupId ?? null)
  return moved.filter((r) => r.thru > 0).map((r) => buildTournamentTeamNotification(t, r))
}

/** The final of the cup, or the match that moved while it is in play; null = that match has nothing to say. */
function cupNotification(t: FollowedTournament, copa: NonNullable<TorneoEnVivo['copa']>, movedGroupId: string | undefined): FollowNotification | null {
  if (t.finished) {
    const final = buildCupNotification(t, {
      score: marcadorDeLaCopaConNombres(copa), finalHeadline: copaDefinida(copa) ? titularDelMarcadorDeLaCopa(copa) : null,
    })
    return { ...final, results: copa.matches.map(avisoDelMatch).flatMap((m) => (m?.terminado ? [m.texto] : [])) }
  }
  const match = copa.matches.find((m) => m.id === movedGroupId)
  const says = match && avisoDelMatch(match)
  if (!match || !says) return null
  return buildMatchNotification(t, {
    groupId: match.id, name: match.grupo, text: says.texto, over: says.terminado, holes: { played: match.jugados, total: match.hoyos.length },
  }, marcadorDeLaCopaConNombres(copa, 'proyectado'))
}

/** What a target's follower reads on this board; empty = nothing to say (the player left, a match not started). */
function notificationsFor(target: Target, ctx: BoardContext, finished: boolean): FollowNotification[] {
  const { board } = ctx
  const table = followTable(board.tournament.format, !!board.copa)
  const t = followedTournament(board, table, finished)
  if (!target.playerId && !target.groupId) {
    if (table === 'individual') return [buildTournamentNotification(t, [...playerRows(board, t.byPoints).values()])]
    if (table === 'teams') return teamTournamentNotifications(t, ctx)
    const cup = table === 'cup' && board.copa ? cupNotification(t, board.copa, ctx.moved?.groupId ?? undefined) : null
    return cup ? [cup] : []
  }
  if (target.playerId && table === 'individual') {
    const card = [...ctx.groups.values()].flatMap((g) => g.players).find((p) => p.playerId === target.playerId)
    const rowId = board.tournament.caminoRondaLibre ? card?.jugadorRondaId : target.playerId
    const row = rowId ? playerRows(board, t.byPoints).get(rowId) : undefined
    return row ? [buildPlayerNotification(t, target.playerId, row)] : []
  }
  if (target.groupId && table === 'teams') {
    const teams = teamsOfGroup(ctx, teamRows(board), target.groupId)
    return isFollowableTeamCard(teams.length) ? [buildTeamNotification(t, target.groupId, teams[0])] : []
  }
  return []
}

function payloadOf(n: FollowNotification, version: number, slug: string, target: Target): string {
  const follow: TournamentFollowRef = { slug, ...(target.playerId ? { playerId: target.playerId } : {}), ...(target.groupId ? { groupId: target.groupId } : {}) }
  return JSON.stringify({
    title: n.title, body: n.body, tag: n.tag, type: 'tournament-follow', finished: n.finished, results: n.results,
    // When the server sent it: a "Dejar de seguir" tapped on it removes nothing followed after (route DELETE).
    data: { url: n.url, version, finished: n.finished, follow, sentAt: Date.now() },
  })
}

/** Team rows of these groups' cards. A failed read only silences those teams. */
async function teamsOfCards(admin: SupabaseClient, groupIds: ReadonlySet<string | null>, groups: ReadonlyMap<string, TournamentGroup>): Promise<Map<string, string[]>> {
  const rondaIds = [...groupIds].map((id) => (id ? groups.get(id)?.rondaId : null)).filter((id): id is string => !!id)
  if (rondaIds.length === 0) return new Map()
  try {
    const equipos = await fetchEquiposDeRondas(admin, rondaIds)
    return new Map([...equipos].map(([rondaId, list]) => [rondaId, list.map((e) => e.id)]))
  } catch (err) {
    void captureError(err, { context: 'push.tournament-update.teams', level: 'warning', meta: { rondaIds } })
    return new Map()
  }
}

async function pushToFollowers(
  admin: SupabaseClient,
  tournament: { id: string; slug: string },
  watchers: readonly TournamentWatcherRow[],
  send: PushSender,
  finished: boolean,
  moved: Moved | null,
  version: number,
): Promise<TournamentPushResult> {
  const groupList = await fetchTournamentGroups(admin, tournament.id)
  const audiences = new Set<Audience>(watchers.map((w) => (w.user_id ? 'user' : 'device')))
  const boards = await boardsFor(tournament.slug, audiences, finished)
  if (!boards) return { status: 'skipped', reason: 'not_public' }

  const groups = new Map(groupList.map((g) => [g.id, g]))
  const targets = targetsOf(watchers, tournament.id)
  const teamGroupIds = new Set(targets.map((t) => t.groupId))
  if (moved && !moved.teamIds && [...boards.values()].some((b) => followTable(b.tournament.format, !!b.copa) === 'teams')) teamGroupIds.add(moved.groupId)
  const teamsOfCard = await teamsOfCards(admin, teamGroupIds, groups)
  const subscriptions = await subscriptionsOfIdentities(admin, watchers)

  let sent = 0, failed = 0, transientFailed = 0
  const stale = new Set<string>()
  for (const target of targets) {
    try {
      const userIds = new Set(target.watchers.map((w) => w.user_id))
      const deviceIds = new Set(target.watchers.map((w) => w.push_subscription_id).filter(Boolean))
      const rowsOf: Record<Audience, WatcherSubscriptionRow[]> = {
        user: subscriptions.filter((s) => audienceOf(s, userIds) === 'user'),
        device: subscriptions.filter((s) => deviceIds.has(s.id) && audienceOf(s, userIds) === 'device'),
      }
      const reached: WatcherSubscriptionRow[] = []
      const delivery: Pick<DeliveryResult, 'deliveredEndpoints' | 'staleEndpoints'> = { deliveredEndpoints: [], staleEndpoints: [] }
      for (const [audience, board] of boards) {
        const rows = rowsOf[audience]
        const notifications = rows.length > 0 ? notificationsFor(target, { board, groups, teamsOfCard, moved }, finished) : []
        if (notifications.length === 0) continue
        for (const notification of notifications) {
          const ttlSeconds = notification.finished ? TTL_ROUND_FINISHED_SECONDS : TTL_ROUND_UPDATE_SECONDS
          const result = await deliverToSubscriptions(rows, payloadOf(notification, version, tournament.slug, target), send, { ttlSeconds })
          sent += result.sent; failed += result.failed; transientFailed += result.transientFailed
          delivery.deliveredEndpoints.push(...result.deliveredEndpoints)
          delivery.staleEndpoints.push(...result.staleEndpoints)
        }
        reached.push(...rows)
      }
      for (const endpoint of delivery.staleEndpoints) stale.add(endpoint)
      if (reached.length > 0) await removeTournamentWatchers(admin, tournament.id, target.target, watchersToRemove(reached, delivery, { finished }))
    } catch (err) {
      void captureError(err, { context: 'push.tournament-update.target', meta: { tournamentId: tournament.id, target: target.target, finished } })
    }
  }
  await deleteStaleSubscriptions(admin, [...stale])
  return { status: 'sent', sent, failed, transientFailed, cleaned: stale.size }
}

/**
 * When this push started, before it read anything: whatever changed last has the highest version, so the service worker
 * never replaces it with an older board (two groups closing holes at once can arrive out of order), and a push that still
 * read the tournament in play is older than its final. Not a count of holes: correcting a score in a reopened tournament
 * adds none.
 */
const versionNow = () => Date.now()

/**
 * A group closed a hole (or its card): the tournament's followers, and those of this group's players and team, get the
 * board as it is now. Inert without followers: the board is not armed. `movedTeamIds`: the teams that closed the hole
 * when not all of the card did (each one goes at its own pace in a shared-ball card).
 */
export async function pushTournamentUpdate(
  admin: SupabaseClient, rondaId: string, send: PushSender = sendWebPush, movedTeamIds?: readonly string[],
): Promise<TournamentPushResult> {
  const version = versionNow()
  const card = await fetchTorneoDeLaTarjeta(admin, rondaId)
  if (!card?.torneoId) return { status: 'skipped', reason: 'not_a_tournament_card' }
  const groupPlayers = new Set((card.inscritos ?? []).map((i) => i.playerId))
  const watchers = (await fetchTournamentWatchers(admin, card.torneoId)).filter((w) =>
    w.player_id ? groupPlayers.has(w.player_id) : w.group_id ? w.group_id === card.grupoId : true)
  if (watchers.length === 0) return { status: 'skipped', reason: 'no_watchers' }
  // A card that moves once the tournament is closed (the organizer corrects a score) still sends a final.
  return pushToFollowers(admin, { id: card.torneoId, slug: card.slug }, watchers, send, FINALIZADO_STATUSES.has(card.estado ?? ''), { groupId: card.grupoId ?? null, teamIds: movedTeamIds }, version)
}

/** The tournament closed: every follower gets the final result, and whoever received it stops following. */
export async function pushTournamentFinal(admin: SupabaseClient, tournamentId: string, send: PushSender = sendWebPush): Promise<TournamentPushResult> {
  const version = versionNow()
  const watchers = await fetchTournamentWatchers(admin, tournamentId)
  if (watchers.length === 0) return { status: 'skipped', reason: 'no_watchers' }
  const { data, error } = await admin.from('tournaments').select('slug').eq('id', tournamentId).maybeSingle()
  if (error) throw new Error(`tournament read: ${error.message}`)
  const slug = (data as { slug?: string } | null)?.slug
  if (!slug) return { status: 'skipped', reason: 'not_public' }
  return pushToFollowers(admin, { id: tournamentId, slug }, watchers, send, true, null, version)
}
