// src/app/api/torneos/[slug]/parejas/handicap/propuesta/route.ts
//
// HCP de los equipos que la app propone antes de crearlos (pantalla 12 del diseño v4, «Equipos»). Solo el organizador y
// solo antes de iniciar (`leerParaIniciar`). Solo lee: no escribe nada.
// POST `{ equipos: string[][] }` (ids de inscritos) → `{ equipos: HandicapDeEquipoPropuesto[] | null }`, en el mismo
// orden; null = el formato no tiene HCP de equipo (mejor bola). POST y no GET: la lista de ids no cabe bien en la URL.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { leerParaIniciar } from '@/lib/data/tournaments/leer-para-iniciar'
import { handicapsDeEquiposPropuestos } from '@/lib/data/tournaments/handicap-de-parejas'

export const dynamic = 'force-dynamic'

/** Tope holgado: 200 inscritos en parejas son 100 equipos; un equipo es de 2 a 4 (o el trío). */
const bodySchema = z.object({
  equipos: z.array(z.array(z.string().uuid()).min(1).max(4)).max(150),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  const svc = createAdminClient()
  const lectura = await leerParaIniciar(svc, slug, user.id)
  if (!lectura.ok) return NextResponse.json({ error: lectura.error }, { status: lectura.status })
  try {
    return NextResponse.json({ equipos: await handicapsDeEquiposPropuestos(svc, lectura, parsed.data.equipos) })
  } catch (err) {
    void captureError(err, { context: 'api.parejas.handicap.propuesta', level: 'error', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo calcular el hándicap de los equipos. Intenta de nuevo.' }, { status: 500 })
  }
}
