// src/app/api/torneos/[slug]/cupo/route.ts
//
// PATCH — quien tenga tournament.edit (dueño o admin) amplía (o ajusta) el cupo máximo del torneo
// (`tournaments.max_players`). Política "bloquear + ampliar": el alta se bloquea
// al llegar al cupo; para agregar más, se sube el cupo acá. El plan Pro que se exige es el del dueño.
// No se puede bajar por debajo de los ya inscritos (validado en `updateMaxPlayers`).

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { updateMaxPlayers } from '@/lib/data/tournaments/cupo'
import { captureError } from '@/lib/error-tracking'
import { checkFeatureAccess, rechazoDeFeature } from '@/golf/billing/require-feature'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { denyWithoutPermission } from '@/lib/api/tournament-access'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  // null = quitar el tope (sin cupo).
  maxPlayers: z.number().int().min(1).nullable(),
})

function httpStatusFor(reason: string): number {
  switch (reason) {
    case 'below_current':
      return 409
    case 'invalid_value':
      return 400
    case 'not_found':
      return 404
    default:
      return 500
  }
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  // Rate limit: 10 cupo changes per hour per organizer
  const rl = checkRateLimit(`cupo:${user.id}`, 10, 60 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'rate_limited' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  const admin = createAdminClient()
  const { data: t, error: errT } = await admin
    .from('tournaments')
    .select('id, organizer_id')
    .eq('slug', params.slug)
    .single()
  if (errT || !t) {
    return NextResponse.json({ error: 'tournament_not_found' }, { status: 404 })
  }
  const torneo = t as { id: string; organizer_id: string }
  const denied = await denyWithoutPermission(admin, torneo, user.id, 'tournament.edit', { context: 'api.organizador.cupo.access' })
  if (denied) return denied

  // Pro gate on the owner's plan: an admin of the tournament spends the owner's plan, not their own.
  const access = await checkFeatureAccess(admin, torneo.organizer_id, 'tournament-quota')
  const rechazo = rechazoDeFeature(access, 'tournament-quota')
  if (rechazo) return NextResponse.json(rechazo.body, { status: rechazo.status })

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const parsed = bodySchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_body', detail: parsed.error.flatten() },
      { status: 400 }
    )
  }

  const result = await updateMaxPlayers(admin, torneo.id, parsed.data.maxPlayers)
  if (!result.ok) {
    if (result.reason === 'unknown') {
      void captureError(new Error(result.detalle ?? result.message), {
        context: 'api.organizador.cupo.update',
        meta: { slug: params.slug },
      })
    }
    return NextResponse.json(
      { error: result.reason, message: result.message, approved: result.approved },
      { status: httpStatusFor(result.reason) }
    )
  }

  return NextResponse.json({ ok: true, maxPlayers: result.maxPlayers, approved: result.approved })
}
