/**
 * /api/push/follow-tournament — follow / stop following a tournament, one of its players or one of its teams on THIS
 * device. Same contract as /api/push/follow (rounds): with a session the follow is the user's (every device, signed-in
 * view); without one, this device's. Endpoint allowlist, proof of possession (`auth`) for an existing endpoint, caps
 * per tournament and per follower (tournament-watchers.ts), and rate limits per IP and per follower.
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { checkRateLimit, checkRateLimitPersistente, clientIpFrom, rateLimitHeaders } from '@/lib/rate-limit'
import { captureError } from '@/lib/error-tracking'
import { SLUG_TORNEO_VALIDO } from '@/lib/data/tournaments/en-vivo-servidor'
import { PushSubscriptionJsonSchema, PushSubscriptionProofSchema } from '@/lib/push/schemas'
import { upsertPushSubscription, findOwnedSubscription, SubscriptionOwnershipError } from '@/lib/push/subscriptions'
import { addTournamentWatcher, FollowLimitError, removeTournamentFollow, resolveTournamentFollow } from '@/lib/push/tournament-watchers'
import { WatcherLimitError } from '@/lib/push/watchers'

export const dynamic = 'force-dynamic'

const TargetSchema = z.object({
  slug: z.string().regex(SLUG_TORNEO_VALIDO),
  playerId: z.string().uuid().optional(),
  groupId: z.string().uuid().optional(),
})
const oneTarget = (t: { playerId?: string; groupId?: string }) => !(t.playerId && t.groupId)

const FollowSchema = TargetSchema.extend({ subscription: PushSubscriptionJsonSchema }).refine(oneTarget)
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000
const UnfollowSchema = TargetSchema.extend({
  subscription: PushSubscriptionProofSchema.optional(),
  // How long ago "Dejar de seguir" was tapped, by the device's own clock, and when the server sent the notification it
  // was tapped on: a late or slow request removes only what was followed before both.
  tappedMsAgo: z.number().int().min(0).max(ONE_YEAR_MS).optional(),
  sentAt: z.number().int().min(0).optional(),
}).refine(oneTarget)

const RATE_LIMIT_PER_MINUTE = 20
// A club's wifi is one IP for everyone watching from the clubhouse: the follow per IP only stops a flood.
const FOLLOWS_PER_IP_PER_MINUTE = 60
// Above the follows one follower may have (MAX_FOLLOWS_PER_IDENTITY): it only stops a follow/unfollow flood.
const FOLLOWS_PER_FOLLOWER_PER_MINUTE = 20
// Without a session every endpoint is a new follower: this bounds one IP inventing endpoints to fill a tournament,
// counted in the base and over an hour, so a burst of spectators on the club's wifi still fits.
const FOLLOWS_WITHOUT_SESSION_PER_IP_AND_TOURNAMENT_PER_HOUR = 200

function tooMany(rl: ReturnType<typeof checkRateLimit>) {
  return NextResponse.json({ error: 'Demasiadas solicitudes', code: 'rate_limited' }, { status: 429, headers: rateLimitHeaders(rl) })
}

async function currentUserId(): Promise<string | null> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    return user?.id ?? null
  } catch {
    return null
  }
}

export async function POST(request: NextRequest) {
  const rl = checkRateLimit(`push-follow-tournament:${clientIpFrom(request)}`, FOLLOWS_PER_IP_PER_MINUTE, 60_000)
  if (!rl.allowed) return tooMany(rl)

  const raw = await request.json().catch(() => null)
  const parsed = FollowSchema.safeParse(raw)
  if (!parsed.success) {
    const endpoint = (raw as { subscription?: { endpoint?: unknown } } | null)?.subscription?.endpoint
    if (typeof endpoint === 'string') {
      void captureError('push endpoint rechazado', { context: 'push.follow-tournament.endpoint', level: 'warning', meta: { endpoint: endpoint.slice(0, 120) } })
    }
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }
  const { subscription, ...ref } = parsed.data
  const userId = await currentUserId()

  const rlFollower = checkRateLimit(
    `push-follow-tournament:${userId ?? subscription.endpoint}:${ref.slug}`, FOLLOWS_PER_FOLLOWER_PER_MINUTE, 60_000,
  )
  if (!rlFollower.allowed) return tooMany(rlFollower)
  if (!userId) {
    const rlAnonymous = await checkRateLimitPersistente(
      `push-follow-tournament-anonymous:${clientIpFrom(request)}:${ref.slug}`, FOLLOWS_WITHOUT_SESSION_PER_IP_AND_TOURNAMENT_PER_HOUR, 60 * 60_000,
    )
    if (!rlAnonymous.allowed) return tooMany(rlAnonymous)
  }

  try {
    const admin = createAdminClient()

    const follow = await resolveTournamentFollow(admin, ref)
    if (follow === 'not_found') return NextResponse.json({ error: 'Torneo no encontrado' }, { status: 404 })
    if (follow === 'not_live') {
      return NextResponse.json({ error: 'El torneo no está en juego', code: 'tournament_not_live' }, { status: 409 })
    }
    if (follow === 'not_followable') {
      return NextResponse.json({ error: 'Esto no se puede seguir en este torneo', code: 'not_followable' }, { status: 409 })
    }

    const { id: subscriptionId } = await upsertPushSubscription(admin, { subscription, userId: userId ?? undefined })
    const identity = userId
      ? { kind: 'user' as const, userId }
      : { kind: 'device' as const, subscriptionId }
    await addTournamentWatcher(admin, follow, identity)

    return NextResponse.json({ following: true, identity: identity.kind })
  } catch (err) {
    if (err instanceof SubscriptionOwnershipError) {
      return NextResponse.json({ error: 'La suscripción pertenece a otro dispositivo', code: 'device_owned_by_other' }, { status: 409 })
    }
    if (err instanceof WatcherLimitError) {
      return NextResponse.json({ error: 'Este torneo ya tiene el máximo de seguidores', code: 'tournament_full' }, { status: 429 })
    }
    if (err instanceof FollowLimitError) {
      return NextResponse.json({ error: 'Ya sigues el máximo en este torneo', code: 'follow_limit' }, { status: 429 })
    }
    void captureError(err, { context: 'push.follow-tournament', meta: { ...ref } })
    return NextResponse.json({ error: 'No se pudo activar el seguimiento' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const rl = checkRateLimit(`push-unfollow-tournament:${clientIpFrom(request)}`, RATE_LIMIT_PER_MINUTE, 60_000)
  if (!rl.allowed) return tooMany(rl)

  const parsed = UnfollowSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }
  const { subscription, tappedMsAgo, sentAt, ...ref } = parsed.data
  const createdBefore = tappedMsAgo === undefined && sentAt === undefined
    ? undefined
    : new Date(Math.min(Date.now() - (tappedMsAgo ?? 0), sentAt ?? Infinity)).toISOString()

  try {
    const userId = await currentUserId()
    if (!userId && !subscription) {
      return NextResponse.json({ error: 'Falta la suscripción del dispositivo' }, { status: 400 })
    }
    const admin = createAdminClient()

    const owned = subscription ? await findOwnedSubscription(admin, subscription.endpoint, subscription.keys.auth) : null
    if (subscription && !owned && !userId) {
      return NextResponse.json({ error: 'Suscripción no encontrada' }, { status: 404 })
    }
    // The device's `auth` proves it is that user's: from the notification with the app closed there is no session,
    // but the follow that pushes to this device is the user's. It goes too.
    const userIds = [...new Set([userId, owned?.user_id].filter((id): id is string => !!id))]
    await removeTournamentFollow(admin, ref, { subscriptionIds: owned ? [owned.id] : [], userIds }, createdBefore)

    return NextResponse.json({ following: false })
  } catch (err) {
    void captureError(err, { context: 'push.unfollow-tournament', meta: { ...ref } })
    return NextResponse.json({ error: 'No se pudo dejar de seguir' }, { status: 500 })
  }
}
