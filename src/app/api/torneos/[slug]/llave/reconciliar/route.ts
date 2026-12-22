// src/app/api/torneos/[slug]/llave/reconciliar/route.ts
//
// POST — El organizador pone al día la llave de match play con el torneo en juego (plan
// docs/superpowers/plans/2026-12-19-llaves-match-play.md §5, «Avanzar»): avanza los cruces cuya tarjeta cerró con
// ganador y crea el grupo y la tarjeta de cada cruce que quedó completo. Sin body: todo se recalcula desde la base
// (`reconciliarLaLlave`), y llamarla dos veces deja lo mismo. El servidor la corre solo al cerrarse la tarjeta de un
// cruce (`avanzarLlaveTrasCerrarTarjeta`); esta ruta es la del panel.

import { NextRequest, NextResponse } from 'next/server'
import { reconciliarLaLlave } from '@/lib/data/tournaments/llave-reconciliar'
import { torneoDelOrganizador } from '@/lib/api/gestion-en-juego'
import { createClient as createServerClient } from '@/utils/supabase/server'

export const dynamic = 'force-dynamic'

export async function POST(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  const acceso = await torneoDelOrganizador(slug, user, 'play.run')
  if (!acceso.ok) return acceso.respuesta

  const res = await reconciliarLaLlave(acceso.svc, acceso.torneo.id)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
  const { ok: _ok, ...resumen } = res
  return NextResponse.json({ ok: true, ...resumen })
}
