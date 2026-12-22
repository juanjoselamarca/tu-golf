/**
 * Followed tournaments, players and teams — client plumbing, like round-notifications.ts for rounds: subscribes THIS
 * device and calls /api/push/follow-tournament, with and without an account. What a follow points at and its tag come
 * from src/golf/notifications/tournament-follow.ts; the notification itself is pushed by the server.
 */

import { isPushSupported, ensurePushSubscription, getCurrentPushSubscription } from './push-notifications'
import { postToServiceWorker } from './round-notifications'
import { captureError } from './error-tracking'
import { followTag, type TournamentFollowRef } from '@/golf/notifications/tournament-follow'

const FOLLOW_TOURNAMENT_API = '/api/push/follow-tournament'
const FOLLOWED_TOURNAMENTS_KEY = 'golfers-followed-tournaments'
const FOLLOWED_TOURNAMENTS_CHANGED = 'golfers-followed-tournaments-changed'
/** Where public/sw.js (CACHE_STOPPED_FOLLOWS) keeps each follow stopped from its notification, until a board reads it. */
export const STOPPED_FOLLOWS_CACHE = 'golfers-seguimientos-detenidos-v1'

export const isSameFollow = (a: TournamentFollowRef, b: TournamentFollowRef) =>
  a.slug === b.slug && (a.playerId ?? null) === (b.playerId ?? null) && (a.groupId ?? null) === (b.groupId ?? null)

/** Only the target, never anything else the caller's object carries. */
const refOf = ({ slug, playerId, groupId }: TournamentFollowRef): TournamentFollowRef =>
  ({ slug, ...(playerId ? { playerId } : {}), ...(groupId ? { groupId } : {}) })

export function getFollowedTournaments(): TournamentFollowRef[] {
  try {
    const stored = localStorage.getItem(FOLLOWED_TOURNAMENTS_KEY)
    return stored ? JSON.parse(stored) : []
  } catch {
    return []
  }
}

function saveFollowedTournaments(follows: TournamentFollowRef[]): void {
  try { localStorage.setItem(FOLLOWED_TOURNAMENTS_KEY, JSON.stringify(follows)) } catch { /* private mode / no storage */ }
  window.dispatchEvent(new Event(FOLLOWED_TOURNAMENTS_CHANGED))
}

/** `onChange` runs whenever this device's list changes. Returns the cleanup. */
export function subscribeFollowedTournaments(onChange: () => void): () => void {
  window.addEventListener(FOLLOWED_TOURNAMENTS_CHANGED, onChange)
  return () => window.removeEventListener(FOLLOWED_TOURNAMENTS_CHANGED, onChange)
}

export function isFollowingTournament(ref: TournamentFollowRef): boolean {
  return getFollowedTournaments().some((f) => isSameFollow(f, ref))
}

/** On sign-out: this device no longer gets any tournament (releasePushOnSignOut), so none shows as followed. */
export function forgetFollowedTournaments(): void {
  try { localStorage.removeItem(FOLLOWED_TOURNAMENTS_KEY) } catch { /* private mode / no storage */ }
  window.dispatchEvent(new Event(FOLLOWED_TOURNAMENTS_CHANGED))
}

export type TournamentFollowOutcome = 'ok' | 'unsupported' | 'permission_denied' | 'not_live' | 'rate_limited' | 'full' | 'error'

/**
 * Follow the tournament, one of its players or one of its teams on THIS device: ensures the push subscription (asks
 * for permission if needed), registers it with the follow on the server, and only with the server's OK marks it as
 * followed here.
 */
export async function followTournament(ref: TournamentFollowRef): Promise<TournamentFollowOutcome> {
  if (!isPushSupported()) return 'unsupported'

  const subscription = await ensurePushSubscription()
  if (!subscription) return Notification.permission === 'denied' ? 'permission_denied' : 'error'

  const target = refOf(ref)
  try {
    const res = await fetch(FOLLOW_TOURNAMENT_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...target, subscription }),
    })
    if (res.status === 409 || res.status === 429) {
      const { code } = await res.json().catch(() => ({})) as { code?: string }
      if (code === 'tournament_not_live') return 'not_live'
      if (code === 'rate_limited') return 'rate_limited'
      if (code === 'tournament_full' || code === 'follow_limit') return 'full'
      return 'error'
    }
    if (!res.ok) return 'error'
  } catch (err) {
    void captureError(err, { context: 'notif.follow-tournament', level: 'warning', meta: { ...target } })
    return 'error'
  }

  saveFollowedTournaments([...getFollowedTournaments().filter((f) => !isSameFollow(f, target)), target])
  return 'ok'
}

const UNFOLLOW_RETRY_DELAYS_MS = [0, 500, 1500]

/** Tells the server that this device (and the user, with a session) stops following. Three tries; true if confirmed. */
async function unfollowOnServer(target: TournamentFollowRef): Promise<boolean> {
  const subscription = await getCurrentPushSubscription()
  const body = JSON.stringify({
    ...target,
    subscription: subscription ? { endpoint: subscription.endpoint, keys: { auth: subscription.keys.auth } } : undefined,
  })
  for (const delay of UNFOLLOW_RETRY_DELAYS_MS) {
    if (delay > 0) await new Promise((r) => setTimeout(r, delay))
    try {
      const res = await fetch(FOLLOW_TOURNAMENT_API, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
      // 404 = the server no longer has this device: nothing left to stop. Nor does a device without a subscription
      // and without a session (400): nothing pushes to it.
      if (res.ok || res.status === 404 || (!subscription && res.status === 400)) return true
    } catch { /* network: retry */ }
  }
  return false
}

/** Stop following. Honest state: if the server did not confirm (it would keep pushing), the follow comes back and false is returned. */
export async function unfollowTournament(ref: TournamentFollowRef): Promise<boolean> {
  const target = refOf(ref)
  const current = getFollowedTournaments()
  const wasFollowing = current.some((f) => isSameFollow(f, target))
  saveFollowedTournaments(current.filter((f) => !isSameFollow(f, target)))
  if (isPushSupported()) void postToServiceWorker({ type: 'CLEAR_NOTIFICATION', payload: { tag: followTag(target) } }).catch(() => {})

  const ok = await unfollowOnServer(target)
  if (!ok) {
    if (wasFollowing) saveFollowedTournaments([...getFollowedTournaments().filter((f) => !isSameFollow(f, target)), target])
    void captureError('unfollow de torneo no confirmado por el servidor', { context: 'notif.unfollow-tournament', level: 'warning', meta: { ...target } })
  }
  return ok
}

/** The follow the service worker says was stopped from its notification («Dejar de seguir», public/sw.js), or null. */
export function unfollowedFromNotification(data: unknown): TournamentFollowRef | null {
  const message = data as { type?: unknown; follow?: Partial<TournamentFollowRef> } | null
  if (message?.type !== 'UNFOLLOW_TOURNAMENT' || typeof message.follow?.slug !== 'string') return null
  return refOf(message.follow as TournamentFollowRef)
}

const forgetFollows = (stopped: TournamentFollowRef[]) => {
  if (stopped.length > 0) saveFollowedTournaments(getFollowedTournaments().filter((f) => !stopped.some((s) => isSameFollow(f, s))))
}

/** Applies the stops the service worker kept (dropFollowsStoppedFromNotifications), and forgets them. */
export async function forgetFollowsKeptByServiceWorker(): Promise<void> {
  if (typeof caches === 'undefined') return
  const cache = await caches.open(STOPPED_FOLLOWS_CACHE)
  const kept = await cache.keys()
  const stopped = await Promise.all(kept.map(async (request) => {
    try { return unfollowedFromNotification(JSON.parse((await (await cache.match(request))?.text()) ?? 'null')) } catch { return null }
  }))
  forgetFollows(stopped.filter((ref): ref is TournamentFollowRef => ref !== null))
  await Promise.all(kept.map((request) => cache.delete(request)))
}

/**
 * A follow stopped from its notification leaves this device's list: from what the service worker kept, when the board
 * opens (the app may have been closed when it was tapped), and from its message while the board is open. Only the
 * list: the service worker already told the server, guarded by when that notification was sent, and a DELETE from here
 * would skip that guard. Returns the cleanup.
 */
export function dropFollowsStoppedFromNotifications(): () => void {
  const forgetKept = () => forgetFollowsKeptByServiceWorker().catch(() => { /* no Cache Storage: the message still counts */ })
  const onMessage = (e: MessageEvent) => {
    const stopped = unfollowedFromNotification(e.data)
    if (!stopped) return
    forgetFollows([stopped])
    void forgetKept()
  }
  void forgetKept()
  navigator.serviceWorker?.addEventListener('message', onMessage)
  return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
}
