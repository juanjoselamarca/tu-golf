// DELETE /api/torneos/[slug]/players/[playerId]/inscripcion — Borra la inscripción antes de iniciar. Si el inscrito
// está en la llave, la desarma primero (`borrarInscrito`); responde `llaveDesarmada` para que el panel lo avise.
// Permiso `players.manage`.

import { NextResponse } from 'next/server'
import { z } from 'zod'
import { captureError } from '@/lib/error-tracking'
import { torneoDelOrganizador } from '@/lib/api/gestion-en-juego'
import { borrarInscrito } from '@/lib/data/tournaments/borrar-inscrito'
import { createClient as createSessionClient } from '@/utils/supabase/server'

export const dynamic = 'force-dynamic'

export async function DELETE(_req: Request, { params }: { params: Promise<{ slug: string; playerId: string }> }) {
  const { slug, playerId } = await params
  if (!z.string().uuid().safeParse(playerId).success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })

  const supabase = await createSessionClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  const acceso = await torneoDelOrganizador(slug, user, 'players.manage')
  if (!acceso.ok) return acceso.respuesta

  try {
    const res = await borrarInscrito(acceso.svc, acceso.torneo, playerId)
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
    return NextResponse.json({ ok: true, llaveDesarmada: res.llaveDesarmada })
  } catch (err) {
    void captureError(err, { context: 'api.inscripcion.borrar', level: 'error', meta: { slug, playerId } })
    return NextResponse.json({ error: 'No se pudo eliminar la inscripción. Intenta de nuevo.' }, { status: 500 })
  }
}
