// Access of the signed-in viewer for pages. `tournament_access_of` is executable only by the service role.
import 'server-only'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import type { TournamentPermission } from '@/golf/torneo/permissions'
import { getTournamentAccess, type TournamentAccess } from './access'

/** Throws `TournamentAccessReadError` when the read fails. */
export function getViewerTournamentAccess(
  tournament: { id: string },
  userId: string | null | undefined,
): Promise<TournamentAccess> {
  return getTournamentAccess(createAdminClient(), tournament, userId)
}

/**
 * For public pages, where the permission only adds organizer extras: a failed read shows the page as any other viewer
 * sees it instead of failing it for everyone signed in.
 */
export async function viewerCanOrFalse(
  tournament: { id: string },
  userId: string | null | undefined,
  permission: TournamentPermission,
  context: string,
): Promise<boolean> {
  if (!userId) return false
  try {
    return (await getViewerTournamentAccess(tournament, userId)).can(permission)
  } catch (err) {
    void captureError(err, { context, level: 'warning' })
    return false
  }
}
