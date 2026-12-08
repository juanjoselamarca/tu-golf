// Removes an admin from the tournament (and from its sibling in a two-format event) through the RPC, with the user's session.
import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { isUuid } from '@/lib/uuid'
import { removeTournamentMember } from '@/lib/data/tournaments/members'
import { memberWriteFailure, membersContext, membersPanelResponse, membersWriteLimit } from '@/lib/api/tournament-members'

export const dynamic = 'force-dynamic'

export async function DELETE(_req: NextRequest, props: { params: Promise<{ slug: string; userId: string }> }) {
  const { slug, userId } = await props.params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const context = await membersContext(supabase, user.id, slug)
  if (!context.ok) return context.res
  const { ctx } = context
  const limited = membersWriteLimit(ctx.userId)
  if (limited) return limited
  if (!isUuid(userId)) return NextResponse.json({ error: 'invalid_user' }, { status: 400 })

  const result = await removeTournamentMember(ctx.supabase, { tournamentId: ctx.tournament.id, userId })
  if (!result.ok) return memberWriteFailure(result, 'api.torneos.members.delete', slug)
  // Whoever removes themselves can no longer read the list.
  if (userId === ctx.userId) return NextResponse.json({ left: true })
  return membersPanelResponse(ctx, slug)
}
