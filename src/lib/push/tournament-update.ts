/**
 * src/lib/push/tournament-update.ts — the state of a followed tournament, player or team pushed to its followers: one
 * notification per target, replaced on every hole a group closes (`pushTournamentUpdate`) and closed with the result
 * when the tournament closes (`pushTournamentFinal`). Each follower gets the board they would see on the live page:
 * a follow with a user, the signed-in view; a follow by device, the anonymous one.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  buildCupNotification, buildPlayerNotification, buildTeamNotification, buildTournamentNotification,
  type FollowedRow, type FollowedTournament, type FollowNotification,
} from '@/golf/notifications/tournament-follow'
import { isTeamFormat } from '@/golf/formats'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { FINALIZADO_STATUSES } from '@/golf/tournament-live-status'
import { posicionesDeEquipos, posicionesDeJugadores } from '@/app/torneo/[slug]/en-vivo/posiciones-en-vivo'
import { copaDefinida, marcadorDeLaCopaConNombres, titularDelMarcadorDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/copa-texto'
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
import { subscriptionsOfIdentities, watchersToRemove, type WatcherSubscriptionRow } from './watchers'

export type TournamentPushResult =
  | { status: 'skipped'; reason: 'not_a_tournament_card' | 'no_watchers' | 'not_public' }
  | { status: 'sent'; sent: number; failed: number; transientFailed: number; cleaned: number }

type Audience = 'user' | 'device'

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

/**
 * Grows with every hole any group announces and with every card closed: the service worker never replaces what it
 * shows with an older board (two groups closing holes at once can arrive out of order). Read before the board.
 */
async function readTournamentVersion(admin: SupabaseClient, groups: readonly TournamentGroup[]): Promise<number> {
  const rondaIds = groups.map((g) => g.rondaId).filter((id): id is string => !!id)
  if (rondaIds.length === 0) return 0
  const { data, error } = await admin.from('rondas_libres').select('push_hoyos_avisados, estado').in('id', rondaIds)
  if (error) throw new Error(`tournament version read: ${error.message}`)
  const cards = (data ?? []) as Array<{ push_hoyos_avisados: number | null; estado: string | null }>
  return cards.reduce((sum, c) => sum + (c.push_hoyos_avisados ?? 0), 0) * 100 + cards.filter((c) => esRondaCerrada(c.estado)).length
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

/**
 * The boards each audience sees. With a gross tournament both are the same (`vistaPublica` only hides handicaps, which
 * no notification shows): one board for both.
 */
async function boardsFor(slug: string, audiences: ReadonlySet<Audience>): Promise<Map<Audience, TorneoEnVivo> | null> {
  const boards = new Map<Audience, TorneoEnVivo>()
  for (const audience of (['user', 'device'] as const).filter((a) => audiences.has(a))) {
    const gross = [...boards.values()].find((b) => b.tournament.modoReal === 'gross')
    const board = gross ?? await armarTorneoEnVivoParaRuta(slug, { visorConSesion: audience === 'user' })
    if (!board) return null
    boards.set(audience, board)
  }
  return boards
}

/** Same branching as the live page (`LiveView`): which table the board shows. */
function tableOf(board: TorneoEnVivo): 'individual' | 'teams' | 'cup' | null {
  const format = board.tournament.format || 'stroke_play'
  if (isTeamFormat(format)) return 'teams'
  if (format === 'match_play') return board.copa ? 'cup' : null
  return 'individual'
}

/** Individual rows travel in their own format (`vista.formatoFilas`); teams and cup, in the view's. */
function followedTournament(board: TorneoEnVivo, table: ReturnType<typeof tableOf>, finished: boolean): FollowedTournament {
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
    ...(byPoints ? {} : { strokes: neto && p.net_total != null ? p.net_total : p.gross_total }),
    thru: p.thru,
  }]))
}

function teamRows(board: TorneoEnVivo): Map<string, FollowedRow> {
  const positions = posicionesDeEquipos(board.teams)
  return new Map(board.teams.map((t) => [t.id, { name: t.name, position: positions.get(t.id) ?? null, score: t.vs_par, strokes: t.team_total, thru: t.thru }]))
}

interface BoardContext {
  board: TorneoEnVivo
  groups: ReadonlyMap<string, TournamentGroup>
  /** Team rows (`ronda_equipos.id`) of each card. */
  teamsOfCard: ReadonlyMap<string, readonly string[]>
}

/** What a target's follower reads on this board; null = nothing to say (the player left, a cup without score). */
function notificationFor(target: Target, ctx: BoardContext, finished: boolean): FollowNotification | null {
  const { board } = ctx
  const table = tableOf(board)
  const t = followedTournament(board, table, finished)
  if (!target.playerId && !target.groupId) {
    if (table === 'individual') return buildTournamentNotification(t, [...playerRows(board, t.byPoints).values()])
    if (table === 'teams') return buildTournamentNotification(t, [...teamRows(board).values()], { teams: true })
    if (table === 'cup' && board.copa) {
      const score = marcadorDeLaCopaConNombres(board.copa)
      if (!score) return null
      return buildCupNotification(t, { score, finalHeadline: copaDefinida(board.copa) ? titularDelMarcadorDeLaCopa(board.copa) : null })
    }
    return null
  }
  if (target.playerId && table === 'individual') {
    const card = [...ctx.groups.values()].flatMap((g) => g.players).find((p) => p.playerId === target.playerId)
    const rowId = board.tournament.caminoRondaLibre ? card?.jugadorRondaId : target.playerId
    const row = rowId ? playerRows(board, t.byPoints).get(rowId) : undefined
    return row ? buildPlayerNotification(t, target.playerId, row) : null
  }
  if (target.groupId && table === 'teams') {
    const rondaId = ctx.groups.get(target.groupId)?.rondaId
    const rows = teamRows(board)
    const ids = (rondaId ? ctx.teamsOfCard.get(rondaId) ?? [] : []).filter((id) => rows.has(id))
    // A group is one team; a card with two team rows is not one team to follow.
    return ids.length === 1 ? buildTeamNotification(t, target.groupId, rows.get(ids[0]) as FollowedRow) : null
  }
  return null
}

function payloadOf(n: FollowNotification, version: number, slug: string, target: Target): string {
  const follow = { slug, ...(target.playerId ? { playerId: target.playerId } : {}), ...(target.groupId ? { groupId: target.groupId } : {}) }
  return JSON.stringify({
    title: n.title, body: n.body, tag: n.tag, type: 'tournament-follow', finished: n.finished,
    data: { url: n.url, version, finished: n.finished, follow },
  })
}

/** Team rows of the followed teams' cards. A failed read only silences those teams. */
async function teamsOfCards(admin: SupabaseClient, targets: readonly Target[], groups: ReadonlyMap<string, TournamentGroup>): Promise<Map<string, string[]>> {
  const rondaIds = targets.map((t) => (t.groupId ? groups.get(t.groupId)?.rondaId : null)).filter((id): id is string => !!id)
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
): Promise<TournamentPushResult> {
  const groupList = await fetchTournamentGroups(admin, tournament.id)
  const version = await readTournamentVersion(admin, groupList)
  const audiences = new Set<Audience>(watchers.map((w) => (w.user_id ? 'user' : 'device')))
  const boards = await boardsFor(tournament.slug, audiences)
  if (!boards) return { status: 'skipped', reason: 'not_public' }

  const groups = new Map(groupList.map((g) => [g.id, g]))
  const targets = targetsOf(watchers, tournament.id)
  const teamsOfCard = await teamsOfCards(admin, targets, groups)
  const subscriptions = await subscriptionsOfIdentities(admin, watchers)
  const ttlSeconds = finished ? TTL_ROUND_FINISHED_SECONDS : TTL_ROUND_UPDATE_SECONDS

  let sent = 0, failed = 0, transientFailed = 0
  const stale = new Set<string>()
  for (const target of targets) {
    try {
      const userIds = new Set(target.watchers.map((w) => w.user_id).filter(Boolean))
      const deviceIds = new Set(target.watchers.map((w) => w.push_subscription_id).filter(Boolean))
      // An endpoint that is both a follower's device and a followed device gets the signed-in view.
      const rowsOf: Record<Audience, WatcherSubscriptionRow[]> = {
        user: subscriptions.filter((s) => s.user_id != null && userIds.has(s.user_id)),
        device: subscriptions.filter((s) => deviceIds.has(s.id) && !(s.user_id != null && userIds.has(s.user_id))),
      }
      const reached: WatcherSubscriptionRow[] = []
      const delivery: Pick<DeliveryResult, 'deliveredEndpoints' | 'staleEndpoints'> = { deliveredEndpoints: [], staleEndpoints: [] }
      for (const [audience, board] of boards) {
        const rows = rowsOf[audience]
        const notification = rows.length > 0 ? notificationFor(target, { board, groups, teamsOfCard }, finished) : null
        if (!notification) continue
        const result = await deliverToSubscriptions(rows, payloadOf(notification, version, tournament.slug, target), send, { ttlSeconds })
        sent += result.sent; failed += result.failed; transientFailed += result.transientFailed
        delivery.deliveredEndpoints.push(...result.deliveredEndpoints)
        delivery.staleEndpoints.push(...result.staleEndpoints)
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
 * A group closed a hole (or its card): the tournament's followers, and those of this group's players and team, get the
 * board as it is now. Inert without followers: the board is not armed.
 */
export async function pushTournamentUpdate(admin: SupabaseClient, rondaId: string, send: PushSender = sendWebPush): Promise<TournamentPushResult> {
  const card = await fetchTorneoDeLaTarjeta(admin, rondaId)
  if (!card?.torneoId) return { status: 'skipped', reason: 'not_a_tournament_card' }
  const groupPlayers = new Set((card.inscritos ?? []).map((i) => i.playerId))
  const watchers = (await fetchTournamentWatchers(admin, card.torneoId)).filter((w) =>
    w.player_id ? groupPlayers.has(w.player_id) : w.group_id ? w.group_id === card.grupoId : true)
  if (watchers.length === 0) return { status: 'skipped', reason: 'no_watchers' }
  // A card that moves once the tournament is closed (the organizer corrects a score) still sends a final.
  return pushToFollowers(admin, { id: card.torneoId, slug: card.slug }, watchers, send, FINALIZADO_STATUSES.has(card.estado ?? ''))
}

/** The tournament closed: every follower gets the final result, and whoever received it stops following. */
export async function pushTournamentFinal(admin: SupabaseClient, tournamentId: string, send: PushSender = sendWebPush): Promise<TournamentPushResult> {
  const watchers = await fetchTournamentWatchers(admin, tournamentId)
  if (watchers.length === 0) return { status: 'skipped', reason: 'no_watchers' }
  const { data, error } = await admin.from('tournaments').select('slug').eq('id', tournamentId).maybeSingle()
  if (error) throw new Error(`tournament read: ${error.message}`)
  const slug = (data as { slug?: string } | null)?.slug
  if (!slug) return { status: 'skipped', reason: 'not_public' }
  return pushToFollowers(admin, { id: tournamentId, slug }, watchers, send, true)
}
