/**
 * src/lib/push/round-update.ts — empujar el estado ACTUAL de una ronda libre a
 * quienes la siguen. Fuente única del servidor: la usan /api/push/round-update
 * (scorer) y las rutas admin que escriben puntajes o cierran rondas.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import {
  buildSpectatorNotification, buildTeamSpectatorNotification, buildTeamsFinalNotification, shouldNotifySpectators,
  type SpectatorNotification,
} from '@/golf/notifications/spectator'
import {
  deliverToSubscriptions,
  sendWebPush,
  TTL_ROUND_FINISHED_SECONDS,
  TTL_ROUND_UPDATE_SECONDS,
  type PushSender,
} from './deliver'
import { deleteStaleSubscriptions } from './subscriptions'
import { resolveWatcherSubscriptions, removeWatchersByIdentity, watchersToRemove, type Audience } from './watchers'
import { loadRoundForPush, type RoundPushSnapshot, type RoundPushTeams } from './round-snapshot'
import { pushTournamentUpdate } from './tournament-update'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { captureError } from '@/lib/error-tracking'
import { esColumnaInexistente } from '@/lib/red/codigos-postgrest'

export type RoundUpdateResult =
  | { status: 'not_found' }
  /** Ronda en curso sin ningún hoyo cerrado por el grupo: no se avisa a nadie (shouldNotifySpectators). */
  | { status: 'skipped'; reason: 'sin_puntajes' }
  /** El grupo no cerró un hoyo nuevo desde el último aviso (otro guardado del mismo hoyo, una corrección). */
  | { status: 'skipped'; reason: 'hoyo_ya_avisado' }
  | { status: 'sent'; sent: number; failed: number; transientFailed: number; cleaned: number; finished: boolean }

/** El "Resultado final" es la única notificación que sale siempre, con o sin puntajes. */
export function isRoundFinished(snapshot: Pick<RoundPushSnapshot, 'estado'>): boolean {
  return esRondaCerrada(snapshot.estado)
}

/**
 * El resultado final no llegó a todos por un fallo TRANSITORIO del servicio de
 * push: sus watchers siguen en pie y el cliente debe reintentar (force). La
 * ruta responde no-2xx con esto; un 200 dejaba al espectador sin resultado y
 * la fila de round_watchers viva para siempre (review #449 M1). Una
 * suscripción muerta (410/404) no cuenta: ya se borró y nadie la va a
 * alcanzar reintentando (review 5, I-2).
 */
export function needsRetry(result: RoundUpdateResult): boolean {
  return result.status === 'sent' && result.finished && result.transientFailed > 0
}

/** Un aviso de la ronda: lo que lee cada audiencia y el topic con que el servicio de push colapsa los pendientes. */
interface RoundPush {
  payloads: Record<Audience, string>
  topic: string
}

/** Payload que recibe public/sw.js (mismo contrato que el mensaje local del cliente). */
function payloadOf(codigo: string, notif: SpectatorNotification, version?: number): string {
  // El ícono/badge los pone el Service Worker: no se manda un path inexistente.
  return JSON.stringify({
    title: notif.title,
    body: notif.body,
    tag: notif.tag,
    type: 'spectator',
    rondaCodigo: codigo,
    finished: notif.finished,
    data: { url: notif.url, rondaCodigo: codigo, version },
  })
}

/** The push of a round where each player has a card: one for the whole group. */
export function buildRoundUpdatePayload(snapshot: RoundPushSnapshot): string {
  return payloadOf(snapshot.codigo, buildSpectatorNotification({
    courseName: snapshot.courseName,
    codigo: snapshot.codigo,
    players: snapshot.players,
    totalHoles: snapshot.holes,
    hoyosCerrados: snapshot.hoyosCerrados,
    finished: isRoundFinished(snapshot),
    formato: snapshot.formato,
  }))
}

/** A topic takes 32 base64url characters: a uuid without its dashes. */
const topicOfTeam = (teamId: string) => teamId.replaceAll('-', '')

/** One push per team that closed a hole; when the round ends, a single one with who won. */
function teamPushes(snap: RoundPushSnapshot, teams: RoundPushTeams, movedTeamIds: readonly string[]): RoundPush[] {
  const round = { codigo: snap.codigo, courseName: snap.courseName, totalHoles: snap.holes }
  const forEachAudience = (notif: (audience: Audience) => SpectatorNotification) => ({
    user: payloadOf(snap.codigo, notif('user'), teams.version),
    device: payloadOf(snap.codigo, notif('device'), teams.version),
  })
  if (isRoundFinished(snap)) {
    return [{ topic: snap.codigo, payloads: forEachAudience(a => buildTeamsFinalNotification(round, teams.rows[a])) }]
  }
  return movedTeamIds.map(id => ({
    topic: topicOfTeam(id),
    payloads: forEachAudience(a => buildTeamSpectatorNotification(round, teams.rows[a].find(t => t.id === id)!)),
  }))
}

/**
 * Un aviso por hoyo: se queda con el aviso de `hoyosCerrados` solo si nadie avisó ya ese avance. Es un UPDATE
 * condicional (atómico en la base): de dos pedidos simultáneos del mismo hoyo, uno lo gana y el otro no avisa. Si la
 * lectura falla, se avisa igual (como antes del candado): un aviso de más es mejor que uno perdido. Si el envío falla
 * después de ganar, ese resumen se pierde y el próximo hoyo lo trae al día.
 */
export async function reclamarElAvisoDelHoyo(admin: SupabaseClient, rondaId: string, hoyosCerrados: number): Promise<boolean> {
  return ganaElCandado(await admin
    .from('rondas_libres')
    .update({ push_hoyos_avisados: hoyosCerrados })
    .eq('id', rondaId)
    .lt('push_hoyos_avisados', hoyosCerrados)
    .select('id'), { rondaId, hoyosCerrados })
}

/** `reclamarElAvisoDelHoyo` por equipo: los que cerraron un hoyo que nadie avisó. Cada uno va a su ritmo. */
async function reclamarElHoyoDeCadaEquipo(admin: SupabaseClient, teams: RoundPushTeams): Promise<string[]> {
  const started = teams.rows.user.filter(t => t.thru > 0 && teams.scoredByCaller.has(t.id))
  const won = await Promise.all(started.map(async t => ganaElCandado(await admin
    .from('ronda_equipos')
    .update({ push_hoyos_avisados: t.thru })
    .eq('id', t.id)
    .lt('push_hoyos_avisados', t.thru)
    .select('id'), { equipoId: t.id, hoyosCerrados: t.thru })))
  return started.filter((_, i) => won[i]).map(t => t.id)
}

function ganaElCandado(
  { data, error }: { data: unknown[] | null; error: { code?: string; message?: string } | null },
  meta: Record<string, unknown>,
): boolean {
  if (error) {
    // Sin la migración `push_hoyos_avisados` es un aviso, no un error.
    const columnaAusente = esColumnaInexistente(error.code)
    void captureError(new Error(`candado del resumen por hoyo: ${error.code ?? ''} ${error.message ?? ''}`.trim()), {
      context: 'push.round-update.candado', level: columnaAusente ? 'warning' : 'error', meta,
    })
    return true
  }
  return (data ?? []).length > 0
}

export async function pushRoundUpdate(
  admin: SupabaseClient,
  codigo: string,
  send: PushSender = sendWebPush,
  snapshot?: RoundPushSnapshot | null,
  /** `closeTournament` sends one final to the tournament's followers instead of one board per closed card. */
  opts: { skipTournamentFanOut?: boolean } = {},
): Promise<RoundUpdateResult> {
  const snap = snapshot ?? await loadRoundForPush(admin, codigo)
  if (!snap) return { status: 'not_found' }
  // Hasta que el grupo (en bola compartida, un equipo) cierra su primer hoyo no se empuja nada: ni se leen los watchers.
  // En curso, un aviso por hoyo cerrado; el resultado final sale siempre.
  const finished = isRoundFinished(snap)
  const { teams } = snap
  const closedHoles = teams ? Math.max(0, ...teams.rows.user.map(t => t.thru)) : snap.hoyosCerrados
  if (!shouldNotifySpectators(closedHoles, finished)) return { status: 'skipped', reason: 'sin_puntajes' }
  const movedTeamIds = teams && !finished ? await reclamarElHoyoDeCadaEquipo(admin, teams) : undefined
  const isNews = finished || (movedTeamIds ? movedTeamIds.length > 0 : await reclamarElAvisoDelHoyo(admin, snap.rondaId, snap.hoyosCerrados))
  if (!isNews) return { status: 'skipped', reason: 'hoyo_ya_avisado' }

  const subscriptions = await resolveWatcherSubscriptions(admin, codigo)

  let sent = 0, failed = 0, transientFailed = 0, cleaned = 0
  if (subscriptions.length > 0) {
    const group = teams ? null : buildRoundUpdatePayload(snap)
    const pushes = teams ? teamPushes(snap, teams, movedTeamIds ?? []) : [{ payloads: { user: group!, device: group! }, topic: codigo }]
    const ttlSeconds = finished ? TTL_ROUND_FINISHED_SECONDS : TTL_ROUND_UPDATE_SECONDS
    const results = await Promise.all(pushes.flatMap(({ payloads, topic }) => (['user', 'device'] as const).map(audience =>
      deliverToSubscriptions(subscriptions.filter(s => s.audience === audience), payloads[audience], send, { ttlSeconds, topic }))))
    const deliveredEndpoints = results.flatMap(r => r.deliveredEndpoints)
    const staleEndpoints = [...new Set(results.flatMap(r => r.staleEndpoints))]
    for (const r of results) { sent += r.sent; failed += r.failed; transientFailed += r.transientFailed }
    cleaned = staleEndpoints.length
    await deleteStaleSubscriptions(admin, staleEndpoints)
    // Se retiran los watchers sin destino (todas sus suscripciones muertas) y,
    // si la ronda terminó, los que RECIBIERON el resultado. Los de un fallo
    // transitorio quedan para el reintento (ver watchersToRemove).
    await removeWatchersByIdentity(admin, codigo, watchersToRemove(subscriptions, { deliveredEndpoints, staleEndpoints }, { finished }))
  }

  // The tournament of this card moved too (a closed card also changes the cup's official score). After the response:
  // it never delays nor breaks the group's push.
  if (!opts.skipTournamentFanOut) {
    after(() => pushTournamentUpdate(admin, snap.rondaId, send, movedTeamIds).catch((err: unknown) => {
      void captureError(err, { context: 'push.tournament-update', meta: { codigo } })
    }))
  }

  return { status: 'sent', sent, failed, transientFailed, cleaned, finished }
}
