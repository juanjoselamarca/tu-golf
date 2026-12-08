// src/app/api/torneos/[slug]/members/route.ts
//
// GET  — organizers of the tournament (owner + members) for whoever sees it (`tournament.view`), plus whether the
//        caller may change them (`members.manage`).
// POST — adds an account as co-organizer (`admin`) through the RPC `add_tournament_member`, with the USER's client:
//        the RPC is the authority (permission, anti-escalation, owner, cap, both tournaments of an event). The gate
//        here only answers a clean 403 before calling it. The plan that counts is the owner's (`tournament-collab`).

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { checkFeatureAccess, rechazoDeFeature } from '@/golf/billing/require-feature'
import { accessUnavailable, denyWithoutPermission } from '@/lib/api/tournament-access'
import { getTournamentAccess } from '@/lib/data/tournaments/access'
import { addTournamentMember, fetchTournamentOwnerBySlug, httpStatusDelMotivo, listTournamentMembers } from '@/lib/data/tournaments/members'
import { isUuid } from '@/lib/uuid'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const admin = createAdminClient()
  let torneo: Awaited<ReturnType<typeof fetchTournamentOwnerBySlug>>
  try {
    torneo = await fetchTournamentOwnerBySlug(admin, slug)
  } catch (err) {
    return accessUnavailable(err, 'api.torneo.members.tournament')
  }
  if (!torneo) return NextResponse.json({ error: 'tournament_not_found' }, { status: 404 })

  let canManage: boolean
  try {
    const access = await getTournamentAccess(admin, torneo, user.id)
    if (!access.can('tournament.view')) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
    canManage = access.can('members.manage')
  } catch (err) {
    return accessUnavailable(err, 'api.torneo.members.access')
  }

  try {
    const members = await listTournamentMembers(supabase, admin, torneo)
    return NextResponse.json({ members, canManage })
  } catch (err) {
    void captureError(err, { context: 'api.torneo.members.list', meta: { slug } })
    return NextResponse.json({ error: 'read_failed', message: 'No se pudieron leer los organizadores.' }, { status: 500 })
  }
}

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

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

  const plan = await checkFeatureAccess(admin, torneo.organizer_id, 'tournament-collab')
  const rechazo = rechazoDeFeature(plan, 'tournament-collab')
  if (rechazo) return NextResponse.json(rechazo.body, { status: rechazo.status })

  const body = (await req.json().catch(() => null)) as { userId?: unknown } | null
  if (!isUuid(body?.userId)) return NextResponse.json({ error: 'invalid_body' }, { status: 400 })

  const result = await addTournamentMember(supabase, torneo.id, body.userId)
  if (!result.ok) {
    if (result.reason === 'unknown') void captureError(new Error('add_tournament_member failed'), { context: 'api.torneo.members.add', meta: { slug } })
    return NextResponse.json({ error: result.reason, message: result.message }, { status: httpStatusDelMotivo(result.reason) })
  }
  return NextResponse.json({ ok: true })
}
