/**
 * src/lib/push/round-update.ts — empujar el estado ACTUAL de una ronda libre a
 * quienes la siguen. Fuente única del servidor: la usan /api/push/round-update
 * (scorer) y las rutas admin que escriben puntajes o cierran rondas.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { buildSpectatorNotification, shouldNotifySpectators } from '@/golf/notifications/spectator'
import {
  deliverToSubscriptions,
  sendWebPush,
  TTL_ROUND_FINISHED_SECONDS,
  TTL_ROUND_UPDATE_SECONDS,
  type PushSender,
} from './deliver'
import { deleteStaleSubscriptions } from './subscriptions'
import { resolveWatcherSubscriptions, removeWatchersByIdentity, watchersToRemove } from './watchers'
import { loadRoundForPush, type RoundPushSnapshot } from './round-snapshot'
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

/** Payload que recibe public/sw.js (mismo contrato que el mensaje local del cliente). */
export function buildRoundUpdatePayload(snapshot: RoundPushSnapshot): { payload: string; finished: boolean } {
  const finished = isRoundFinished(snapshot)
  const notif = buildSpectatorNotification({
    courseName: snapshot.courseName,
    codigo: snapshot.codigo,
    players: snapshot.players,
    totalHoles: snapshot.holes,
    hoyosCerrados: snapshot.hoyosCerrados,
    finished,
    formato: snapshot.formato,
  })
  // El ícono/badge los pone el Service Worker: no se manda un path inexistente.
  return {
    finished,
    payload: JSON.stringify({
      title: notif.title,
      body: notif.body,
      tag: notif.tag,
      type: 'spectator',
      rondaCodigo: snapshot.codigo,
      finished,
      data: { url: notif.url, rondaCodigo: snapshot.codigo },
    }),
  }
}

/**
 * Un aviso por hoyo: se queda con el aviso de `hoyosCerrados` solo si nadie avisó ya ese avance. Es un UPDATE
 * condicional (atómico en la base): de dos pedidos simultáneos del mismo hoyo, uno lo gana y el otro no avisa. Si la
 * lectura falla, se avisa igual (como antes del candado): un aviso de más es mejor que uno perdido. Si el envío falla
 * después de ganar, ese resumen se pierde y el próximo hoyo lo trae al día.
 */
export async function reclamarElAvisoDelHoyo(admin: SupabaseClient, rondaId: string, hoyosCerrados: number): Promise<boolean> {
  const { data, error } = await admin
    .from('rondas_libres')
    .update({ push_hoyos_avisados: hoyosCerrados })
    .eq('id', rondaId)
    .lt('push_hoyos_avisados', hoyosCerrados)
    .select('id')
  if (error) {
    // Sin la migración `push_hoyos_avisados` es un aviso, no un error.
    const columnaAusente = esColumnaInexistente(error.code)
    void captureError(new Error(`candado del resumen por hoyo: ${error.code ?? ''} ${error.message ?? ''}`.trim()), {
      context: 'push.round-update.candado', level: columnaAusente ? 'warning' : 'error', meta: { rondaId, hoyosCerrados },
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
  // Hasta que el grupo cierra su primer hoyo no se empuja nada: ni se leen los watchers. En curso, un aviso por hoyo
  // cerrado; el resultado final sale siempre.
  const roundFinished = isRoundFinished(snap)
  if (!shouldNotifySpectators(snap.hoyosCerrados, roundFinished)) return { status: 'skipped', reason: 'sin_puntajes' }
  if (!roundFinished && !(await reclamarElAvisoDelHoyo(admin, snap.rondaId, snap.hoyosCerrados))) {
    return { status: 'skipped', reason: 'hoyo_ya_avisado' }
  }

  const subscriptions = await resolveWatcherSubscriptions(admin, codigo)
  const { payload, finished } = buildRoundUpdatePayload(snap)

  let sent = 0, failed = 0, transientFailed = 0, cleaned = 0
  if (subscriptions.length > 0) {
    const result = await deliverToSubscriptions(subscriptions, payload, send, {
      ttlSeconds: finished ? TTL_ROUND_FINISHED_SECONDS : TTL_ROUND_UPDATE_SECONDS,
      topic: codigo,
    })
    await deleteStaleSubscriptions(admin, result.staleEndpoints)
    sent = result.sent; failed = result.failed; transientFailed = result.transientFailed; cleaned = result.staleEndpoints.length
    // Se retiran los watchers sin destino (todas sus suscripciones muertas) y,
    // si la ronda terminó, los que RECIBIERON el resultado. Los de un fallo
    // transitorio quedan para el reintento (ver watchersToRemove).
    await removeWatchersByIdentity(admin, codigo, watchersToRemove(subscriptions, result, { finished }))
  }

  // The tournament of this card moved too (a closed card also changes the cup's official score). After the response:
  // it never delays nor breaks the group's push.
  if (!opts.skipTournamentFanOut) {
    after(() => pushTournamentUpdate(admin, snap.rondaId, send).catch((err: unknown) => {
      void captureError(err, { context: 'push.tournament-update', meta: { codigo } })
    }))
  }

  return { status: 'sent', sent, failed, transientFailed, cleaned, finished }
}
