// src/app/api/torneos/[slug]/llave/route.ts
//
// POST — El organizador arma (o vuelve a armar) la llave de match play antes de iniciar (plan
// docs/superpowers/plans/2026-12-19-llaves-match-play.md §5). Body: `{ orden? }`: los ids de los aprobados en el
// orden manual, el primero es la siembra 1 (D2); sin él, por índice. 409 si el torneo ya empezó o no es de llave.
// La lógica vive en `armarLaLlave`; la RPC `armar_llave` la repite bajo el candado de la llave (autoridad).

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { armarLaLlave } from '@/lib/data/tournaments/llave'
import { torneoDelOrganizador } from '@/lib/api/gestion-en-juego'
import { JUGADORES_MAX_DE_LA_LLAVE } from '@/golf/torneo/llave'
import { createClient as createServerClient } from '@/utils/supabase/server'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  orden: z.array(z.string().uuid()).max(JUGADORES_MAX_DE_LA_LLAVE).optional(),
})

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }
  const body = bodySchema.safeParse(raw ?? {})
  if (!body.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })

  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  const acceso = await torneoDelOrganizador(slug, user, 'groups.manage')
  if (!acceso.ok) return acceso.respuesta

  const res = await armarLaLlave(acceso.svc, acceso.torneo, body.data.orden)
  if (res.ok) return NextResponse.json({ ok: true, llave: res.llave })
  return NextResponse.json({ error: res.error }, { status: res.status })
}
