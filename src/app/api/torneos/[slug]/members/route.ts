// Tournament admins from the organizer panel. GET = owner, members and whether the viewer may manage them; POST =
// invite an admin. Writes go through the RPC with the user's session: the database checks `members.manage`, the cap
// and, in a two-format event, writes to both tournaments. Inviting needs the owner's Pro plan; removing does not.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { TOURNAMENT_ADMIN_ROLE } from '@/golf/torneo/permissions'
import { checkFeatureAccess, rechazoDeFeature } from '@/golf/billing/require-feature'
import { OWNER_PLAN_UNVERIFIED_MESSAGE, OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE } from '@/golf/billing/modo-por-plan'
import { denyWithoutPermission } from '@/lib/api/tournament-access'
import { addTournamentMember } from '@/lib/data/tournaments/members'
import { memberWriteFailure, membersAfterWrite, membersContext, membersPanelResponse, membersWriteLimit } from '@/lib/api/tournament-members'

export const dynamic = 'force-dynamic'

const postSchema = z.object({ userId: z.string().uuid() })

async function signedInContext(slug: string) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false as const, res: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) }
  return membersContext(supabase, user.id, slug)
}

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const context = await signedInContext(slug)
  if (!context.ok) return context.res
  return membersPanelResponse(context.ctx, slug)
}

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const context = await signedInContext(slug)
  if (!context.ok) return context.res
  const { ctx } = context
  const limited = membersWriteLimit(ctx.userId)
  if (limited) return limited
  const parsed = postSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'invalid_body' }, { status: 400 })

  // The permission first, so the plan gate does not tell an outsider which plan the owner has.
  const admin = createAdminClient()
  const denied = await denyWithoutPermission(admin, ctx.tournament, ctx.userId, 'members.manage', {
    context: 'api.torneos.members.access',
    forbiddenBody: { error: 'sin_permiso' },
  })
  if (denied) return denied
  // Pro gate on the owner's plan: an admin of the tournament spends the owner's plan, not their own.
  const plan = await checkFeatureAccess(admin, ctx.tournament.organizer_id, 'tournament-collab')
  const rejected = rechazoDeFeature(plan, 'tournament-collab', {
    proRequerido: OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE,
    planNoVerificado: OWNER_PLAN_UNVERIFIED_MESSAGE,
  })
  if (rejected) return NextResponse.json(rejected.body, { status: rejected.status })

  const result = await addTournamentMember(ctx.supabase, {
    tournamentId: ctx.tournament.id,
    userId: parsed.data.userId,
    role: TOURNAMENT_ADMIN_ROLE,
  })
  if (!result.ok) return memberWriteFailure(result, 'api.torneos.members.post', slug)
  return membersAfterWrite(ctx, slug)
}
