import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { isAdmin } from '@/lib/admin'
import { captureError } from '@/lib/error-tracking'
import { pushRoundUpdate } from '@/lib/push/round-update'
import { cerrarRondasAbandonadas, type RondaCerradaAlForzar } from '@/lib/data/ronda-libre-cierre-forzado'
export const dynamic = 'force-dynamic'

export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!(await isAdmin(user?.id, supabase))) return NextResponse.json({ error: 'No tienes permisos para acceder a este recurso' }, { status: 403 })

  const admin = createAdminClient()
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  // Las tarjetas de cruces de una llave no se cierran por edad (`cerrarRondasAbandonadas`): no hay llave que avanzar aquí.
  let data: RondaCerradaAlForzar[]
  let crucesExcluidos: number
  try {
    ({ cerradas: data, crucesExcluidos } = await cerrarRondasAbandonadas(admin, cutoff))
  } catch (err) {
    void captureError(err, { context: 'admin.force-close' })
    return NextResponse.json({ error: 'Error al procesar la solicitud. Intenta de nuevo.' }, { status: 500 })
  }

  const count = data.length

  // Cerrar una ronda es su "Resultado final" para quienes la siguen (y limpia sus watchers).
  // Without the tournament: an abandoned card does not move its board, and N cards of one tournament would build it N times.
  await Promise.allSettled(data.map(r =>
    pushRoundUpdate(admin, r.codigo, undefined, undefined, { skipTournamentFanOut: true }).catch(err =>
      captureError(err, { context: 'push.round-update.force-close', meta: { codigo: r.codigo } }))))

  await admin.from('analytics_events').insert({
    event_type: 'admin_action',
    user_id: user!.id,
    event_data: { action: 'force_close_rondas', entity: 'rondas_libres', details: { count, cutoff, crucesExcluidos } },
  })

  return NextResponse.json({ closed: count })
}
