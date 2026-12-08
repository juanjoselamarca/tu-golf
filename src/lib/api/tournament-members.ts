// HTTP side of `/api/torneos/[slug]/members`: the tournament, the panel body, and the status of each RPC error.
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { accessUnavailable } from '@/lib/api/tournament-access'
import { checkFeatureAccess, rechazoDeFeature, type RechazoFeature } from '@/golf/billing/require-feature'
import { OWNER_PLAN_UNVERIFIED_MESSAGE, OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE } from '@/golf/billing/modo-por-plan'
import { getTournamentAccess, type TournamentAccess } from '@/lib/data/tournaments/access'
import { esParteDeUnEvento } from '@/lib/data/torneos-dos-formatos'
import {
  fetchTournamentMembers,
  type MemberWriteError,
  type MemberWriteResult,
  type TournamentMembersPanel,
} from '@/lib/data/tournaments/members'

export interface MembersContext {
  supabase: SupabaseClient
  userId: string
  tournament: { id: string; organizer_id: string }
}

const STATUS_OF_WRITE_ERROR: Record<MemberWriteError, number> = {
  sin_permiso: 403,
  rol_superior: 403,
  es_el_dueno: 409,
  rol_invalido: 500,
  usuario_no_existe: 404,
  tope_admins: 409,
  vinculo_cambio: 409,
  error: 500,
}

// The route always sends a valid role: `rol_invalido` means the database and the code disagree.
const UNEXPECTED_WRITE_ERRORS: ReadonlySet<MemberWriteError> = new Set(['rol_invalido', 'error'])

/** The tournament behind `slug` for a signed-in user. The session check stays in each route (auth canary). */
export async function membersContext(
  supabase: SupabaseClient,
  userId: string,
  slug: string,
): Promise<{ ok: true; ctx: MembersContext } | { ok: false; res: NextResponse }> {
  const { data: tournament, error } = await supabase
    .from('tournaments')
    .select('id, organizer_id')
    .eq('slug', slug)
    .maybeSingle()
  if (error) {
    void captureError(error, { context: 'api.torneos.members.tournament', meta: { slug } })
    return { ok: false, res: NextResponse.json({ error: 'db_error' }, { status: 500 }) }
  }
  if (!tournament) return { ok: false, res: NextResponse.json({ error: 'not_found' }, { status: 404 }) }
  return { ok: true, ctx: { supabase, userId, tournament } }
}

export function membersWriteLimit(userId: string): NextResponse | null {
  const rl = checkRateLimit(`tournament-members:${userId}`, 30, 60 * 60 * 1000)
  if (rl.allowed) return null
  return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: rateLimitHeaders(rl) })
}

/** Inviting spends the owner's plan, not the inviter's: `null` when the owner's plan allows it. Removing needs no plan. */
export async function invitePlanRejection(
  admin: SupabaseClient,
  tournament: MembersContext['tournament'],
): Promise<RechazoFeature<'tournament-collab'> | null> {
  const plan = await checkFeatureAccess(admin, tournament.organizer_id, 'tournament-collab')
  return rechazoDeFeature(plan, 'tournament-collab', {
    proRequerido: OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE,
    planNoVerificado: OWNER_PLAN_UNVERIFIED_MESSAGE,
  })
}

export async function membersPanelResponse(ctx: MembersContext, slug: string): Promise<NextResponse> {
  const admin = createAdminClient()
  let access: TournamentAccess
  try {
    access = await getTournamentAccess(admin, ctx.tournament, ctx.userId)
  } catch (err) {
    return accessUnavailable(err, 'api.torneos.members.access')
  }
  if (!access.can('tournament.view')) return NextResponse.json({ error: 'sin_permiso' }, { status: 403 })
  const canManage = access.can('members.manage')
  try {
    const [members, inEvent, canInvite] = await Promise.all([
      fetchTournamentMembers(ctx.supabase, ctx.tournament),
      esParteDeUnEvento(ctx.supabase, ctx.tournament.id),
      // Only a free owner hides the search: an unread plan keeps it and the invite answers why.
      canManage
        ? invitePlanRejection(admin, ctx.tournament).then(
          (rejected) => rejected?.status !== 403,
          (err) => {
            void captureError(err, { context: 'api.torneos.members.plan', meta: { slug } })
            return true
          },
        )
        : false,
    ])
    const body: TournamentMembersPanel = {
      ...members,
      inEvent: inEvent === true,
      canManage,
      canInvite,
      viewerId: ctx.userId,
    }
    return NextResponse.json(body)
  } catch (err) {
    void captureError(err, { context: 'api.torneos.members.get', meta: { slug } })
    return NextResponse.json({ error: 'db_error' }, { status: 500 })
  }
}

/** After a successful write. The change is saved even when the re-read fails (or the viewer just removed themselves
 * and can no longer read): answer 200 so the client does not show it as failed, and let it re-read. */
export async function membersAfterWrite(ctx: MembersContext, slug: string): Promise<NextResponse> {
  const res = await membersPanelResponse(ctx, slug)
  return res.ok ? res : NextResponse.json({ saved: true })
}

/** The response to a failed invite or removal. Only what the user cannot cause goes to Sentry. */
export function memberWriteFailure(result: Extract<MemberWriteResult, { ok: false }>, context: string, slug: string): NextResponse {
  if (UNEXPECTED_WRITE_ERRORS.has(result.reason)) {
    void captureError(new Error(result.detail ?? result.reason), { context, meta: { slug, reason: result.reason } })
  }
  return NextResponse.json({ error: result.reason }, { status: STATUS_OF_WRITE_ERROR[result.reason] })
}
