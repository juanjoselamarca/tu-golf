/**
 * Volver a seguir, contra el servidor, lo que este dispositivo sigue: tras volver a entrar (resumePushOnSignIn, en
 * AuthContext) y tras renovar un registro de avisos que murió (renewPushOnOpen, en PushSync). En los dos casos el
 * servidor ya no tiene esos seguimientos para este dispositivo.
 */

import type { TournamentFollowRef } from '@/golf/notifications/tournament-follow'
import { pushRenewalPending, settlePushRenewal, syncPushOnOpen, type PushSyncResult } from '@/lib/push-notifications'
import { followRound, getFollowedRounds, type FollowedRound } from '@/lib/round-notifications'
import { followTournament, getFollowedTournaments } from '@/lib/tournament-notifications'

/** Lo que este dispositivo sigue para una cuenta. */
export interface FollowedHere {
  rounds?: FollowedRound[]
  tournaments?: TournamentFollowRef[]
}

/** A follow that failed for a reason that passes (no signal, the club wifi's one IP over the limit) is tried again. */
const RETRY_LATER: ReadonlySet<string> = new Set(['error', 'rate_limited'])

/**
 * Followed again against the server, not just put back on the list: a follow made here without an account, or one the
 * server dropped while this device had no endpoint, no longer reaches it. Each one is saved only if the server takes it;
 * what is not done when it stops, or failed for a reason that passes, stays in `pending`.
 */
export async function followAgain(pending: Required<FollowedHere>, stopped: () => boolean): Promise<void> {
  for (const r of [...pending.rounds]) {
    if (stopped()) return
    if (!RETRY_LATER.has(await followRound(r.codigo, r.courseName))) pending.rounds = pending.rounds.filter((x) => x !== r)
  }
  for (const t of [...pending.tournaments]) {
    if (stopped()) return
    if (!RETRY_LATER.has(await followTournament(t))) pending.tournaments = pending.tournaments.filter((x) => x !== t)
  }
}

/** Con estos resultados el registro de este dispositivo quedó guardado en el servidor: se puede volver a seguir. */
const SAVED: ReadonlySet<PushSyncResult> = new Set(['recuperado', 'confirmado', 'al-dia'])

/**
 * Al abrir la app: revisa el registro de avisos (syncPushOnOpen) y, si se renovó, vuelve a seguir las rondas y torneos
 * de este dispositivo: el servidor los borró junto con el registro muerto, o quedaron en el registro perdido. La
 * renovación queda pendiente hasta lograrlo (sin señal, la IP del club sobre el límite, la página que se recarga a mitad
 * de camino), con un tope de intentos: settlePushRenewal.
 */
export async function renewPushOnOpen(userId: string, stopped: () => boolean = () => false): Promise<PushSyncResult> {
  const result = await syncPushOnOpen(userId, { stopped })
  if (stopped() || !SAVED.has(result) || !pushRenewalPending(userId)) return result
  const pending = { rounds: getFollowedRounds(), tournaments: getFollowedTournaments() }
  await followAgain(pending, stopped)
  if (!stopped()) settlePushRenewal(userId, pending.rounds.length === 0 && pending.tournaments.length === 0)
  return result
}
