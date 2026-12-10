// La puerta de las rutas de configuración del organizador (`/api/torneos/[slug]/…`): sesión + torneo del slug +
// permiso. FUENTE ÚNICA para el puntaje de la copa (`valor-en-copa`) y sus capitanes (`capitanes`).
import { NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { denyWithoutPermission } from '@/lib/api/tournament-access'
import type { TournamentPermission } from '@/golf/torneo/permissions'

/** El torneo del slug si quien llama tiene `permiso`; si no, la respuesta de rechazo (401, 404, 403 o 503). Un error de lectura LANZA. */
export async function torneoDelOrganizador(slug: string, permiso: TournamentPermission, context: string) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false as const, rechazo: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) }
  const admin = createAdminClient()
  const { data: t, error } = await admin.from('tournaments').select('id, organizer_id').eq('slug', slug).maybeSingle()
  if (error) throw error
  if (!t) return { ok: false as const, rechazo: NextResponse.json({ error: 'tournament_not_found' }, { status: 404 }) }
  const denied = await denyWithoutPermission(admin, t as { id: string }, user.id, permiso, { context })
  if (denied) return { ok: false as const, rechazo: denied }
  return { ok: true as const, supabase, admin, userId: user.id, torneoId: (t as { id: string }).id }
}
