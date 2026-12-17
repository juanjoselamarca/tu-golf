/**
 * Volver a seguir, contra el servidor, lo que este dispositivo sigue: tras volver a entrar (resumePushOnSignIn, en
 * AuthContext) y tras renovar un registro de avisos que murió (renewPushOnOpen, en PushSync). En los dos casos el
 * servidor ya no tiene esos seguimientos para este dispositivo.
 */

import type { TournamentFollowRef } from '@/golf/notifications/tournament-follow'
import { syncPushOnOpen, type PushSyncResult } from '@/lib/push-notifications'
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

/**
 * Al abrir la app: revisa el registro de avisos (syncPushOnOpen) y, si hubo que renovarlo, vuelve a seguir las rondas
 * y torneos de este dispositivo: el servidor los borró junto con el registro muerto, o quedaron en el registro perdido.
 */
export async function renewPushOnOpen(userId: string, stopped: () => boolean = () => false): Promise<PushSyncResult> {
  const result = await syncPushOnOpen(userId, { stopped })
  if (result !== 'recuperado' || stopped()) return result
  await followAgain({ rounds: getFollowedRounds(), tournaments: getFollowedTournaments() }, stopped)
  return result
}
