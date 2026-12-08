// src/app/api/torneos/[slug]/members/[userId]/route.ts
//
// DELETE — removes a co-organizer through the RPC `remove_tournament_member`, with the USER's client (the RPC checks
// `members.manage`, anti-escalation and rejects the owner; in an event it removes from both tournaments).

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { accessUnavailable, denyWithoutPermission } from '@/lib/api/tournament-access'
import { MENSAJES_DE_MIEMBROS, fetchTournamentOwnerBySlug, httpStatusDelMotivo, removeTournamentMember } from '@/lib/data/tournaments/members'
import { isUuid } from '@/lib/uuid'

export const dynamic = 'force-dynamic'

export async function DELETE(_req: NextRequest, props: { params: Promise<{ slug: string; userId: string }> }) {
  const { slug, userId } = await props.params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!isUuid(userId)) return NextResponse.json({ error: 'invalid_user' }, { status: 400 })

  const rl = checkRateLimit(`torneo-members:${user.id}`, 20, 60 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json({ error: 'rate_limited', message: 'Demasiados intentos. Intenta más tarde.' }, { status: 429, headers: rateLimitHeaders(rl) })
  }

  const admin = createAdminClient()
  let torneo: Awaited<ReturnType<typeof fetchTournamentOwnerBySlug>>
  try {
    torneo = await fetchTournamentOwnerBySlug(admin, slug)
  } catch (err) {
    return accessUnavailable(err, 'api.torneo.members.tournament')
  }
  if (!torneo) return NextResponse.json({ error: 'tournament_not_found' }, { status: 404 })
  const denied = await denyWithoutPermission(admin, torneo, user.id, 'members.manage', { context: 'api.torneo.members.access' })
  if (denied) return denied
  if (userId === torneo.organizer_id) {
    return NextResponse.json({ error: 'owner', message: MENSAJES_DE_MIEMBROS.owner }, { status: httpStatusDelMotivo('owner') })
  }

  const result = await removeTournamentMember(supabase, torneo.id, userId)
  if (!result.ok) {
    if (result.reason === 'unknown') void captureError(new Error('remove_tournament_member failed'), { context: 'api.torneo.members.remove', meta: { slug } })
    return NextResponse.json({ error: result.reason, message: result.message }, { status: httpStatusDelMotivo(result.reason) })
  }
  return NextResponse.json({ ok: true })
}
