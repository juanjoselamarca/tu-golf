// HTTP side of tournament permission gates: 403 without the permission, 503 when the access read fails.
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { getTournamentAccess } from '@/lib/data/tournaments/access'
import type { TournamentPermission } from '@/golf/torneo/permissions'

export const ACCESS_UNAVAILABLE_BODY = {
  error: 'access_unavailable',
  message: 'No se pudo verificar tu acceso al torneo. Intenta de nuevo.',
} as const

export async function accessUnavailable(err: unknown, context: string, headers?: HeadersInit): Promise<NextResponse> {
  await captureError(err, { context })
  return NextResponse.json(ACCESS_UNAVAILABLE_BODY, { status: 503, headers })
}

/** null when the user holds `permission`; otherwise the response to return (403, or 503 if the read failed). */
export async function denyWithoutPermission(
  svc: SupabaseClient,
  tournament: { id: string },
  userId: string,
  permission: TournamentPermission,
  options: { context: string; forbiddenBody?: Record<string, unknown>; headers?: HeadersInit },
): Promise<NextResponse | null> {
  try {
    const access = await getTournamentAccess(svc, tournament, userId)
    if (access.can(permission)) return null
  } catch (err) {
    return accessUnavailable(err, options.context, options.headers)
  }
  return NextResponse.json(options.forbiddenBody ?? { error: 'forbidden' }, { status: 403, headers: options.headers })
}
