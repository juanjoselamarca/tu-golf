// GET /api/torneos/[slug]/anotadores
//
// El nombre de cada cuenta elegida para anotar un grupo del torneo (`tournament_groups.anotador_user_id`), por id. El
// panel ya conoce a los jugadores y al organizador, pero no a un anotador que no juega (un padre, un caddie: inbox
// Juanjo 09-dic): sin esto el selector diría «Alguien». La policy SELECT de `profiles` no deja leer el nombre de otro
// desde el navegador, así que va con el cliente de servicio, acotado a las cuentas que ya anotan ESTE torneo y solo
// para quien lo administra.

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { ACCESS_UNAVAILABLE_MESSAGE, getTournamentAccess } from '@/lib/data/tournaments/access'
import { nombresDePerfil } from '@/lib/data/nombres-de-perfil'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  const svc = createAdminClient()
  const { data: torneo, error } = await svc.from('tournaments').select('id').eq('slug', slug).maybeSingle()
  if (error) {
    void captureError(error, { context: 'api.anotadores.torneo', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo leer el torneo' }, { status: 500 })
  }
  if (!torneo) return NextResponse.json({ error: 'Torneo no encontrado' }, { status: 404 })

  try {
    const acceso = await getTournamentAccess(svc, torneo as { id: string }, user.id)
    if (!acceso.can('play.run')) return NextResponse.json({ error: 'Solo el organizador' }, { status: 403 })
  } catch (err) {
    void captureError(err, { context: 'api.anotadores.acceso', meta: { slug } })
    return NextResponse.json({ error: ACCESS_UNAVAILABLE_MESSAGE }, { status: 503 })
  }

  const { data: grupos, error: gErr } = await svc
    .from('tournament_groups')
    .select('anotador_user_id')
    .eq('tournament_id', (torneo as { id: string }).id)
    .not('anotador_user_id', 'is', null)
  if (gErr) {
    void captureError(gErr, { context: 'api.anotadores.grupos', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo leer los grupos' }, { status: 500 })
  }
  const ids = [...new Set((grupos ?? []).map((g) => g.anotador_user_id as string))]
  let perfiles: Map<string, string>
  try {
    perfiles = await nombresDePerfil(ids)
  } catch (err) {
    void captureError(err, { context: 'api.anotadores.nombres', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo leer los nombres' }, { status: 500 })
  }
  const nombres: Record<string, string> = {}
  for (const id of ids) {
    const nombre = perfiles.get(id)
    if (nombre) nombres[id] = nombre
  }
  return NextResponse.json({ nombres })
}
