import { after, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { isAdmin } from '@/lib/admin'
import { captureError } from '@/lib/error-tracking'
import { pushRoundUpdate } from '@/lib/push/round-update'
import { avanzarLlaveTrasCerrarTarjetas } from '@/lib/data/tournaments/llave-reconciliar'
export const dynamic = 'force-dynamic'

export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!(await isAdmin(user?.id, supabase))) return NextResponse.json({ error: 'No tienes permisos para acceder a este recurso' }, { status: 403 })

  const admin = createAdminClient()
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  const { data, error } = await admin
    .from('rondas_libres')
    .update({ estado: 'finalizada' })
    .eq('estado', 'en_curso')
    .lt('created_at', cutoff)
    .select('id, codigo, formato_juego')

  if (error) return NextResponse.json({ error: 'Error al procesar la solicitud. Intenta de nuevo.' }, { status: 500 })

  const count = data?.length ?? 0

  // Cerrar una ronda es su "Resultado final" para quienes la siguen (y limpia sus watchers).
  // Without the tournament: an abandoned card does not move its board, and N cards of one tournament would build it N times.
  await Promise.allSettled((data ?? []).map(r =>
    pushRoundUpdate(admin, r.codigo as string, undefined, undefined, { skipTournamentFanOut: true }).catch(err =>
      captureError(err, { context: 'push.round-update.force-close', meta: { codigo: r.codigo } }))))

  // Una tarjeta de un cruce de llave que se cierra así también avanza la llave (match terminado con ganador; uno
  // abandonado queda para el comité). Después de responder: nunca frena el cierre.
  const tarjetas = (data ?? []).map((r) => ({ rondaId: r.id as string, formato: (r.formato_juego as string | null) ?? null, estado: 'finalizada' }))
  after(() => avanzarLlaveTrasCerrarTarjetas(admin, tarjetas))

  await admin.from('analytics_events').insert({
    event_type: 'admin_action',
    user_id: user!.id,
    event_data: { action: 'force_close_rondas', entity: 'rondas_libres', details: { count, cutoff } },
  })

  return NextResponse.json({ closed: count })
}
