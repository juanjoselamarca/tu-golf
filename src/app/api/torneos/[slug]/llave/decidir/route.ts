// src/app/api/torneos/[slug]/llave/decidir/route.ts
//
// POST — El comité decide un cruce de la llave de match play (plan docs/superpowers/plans/2026-12-19-llaves-match-play.md
// §5, «Decidir»). Solo el organizador (`groups.manage`, el permiso de la llave; D1: el anotador nunca decide un
// desempate). Body:
//   { accion: 'adjudicar', cruceId, decision: 'desempate' | 'walkover' | 'retiro' | 'comite', ganador }
//   { accion: 'confirmar', cruceId, ganador }   (el ganador que da la tarjeta cerrada; avanza como 'jugado')
//   { accion: 'deshacer', cruceId }
// La lógica vive en `decidirCruce`: todo por RPC bajo el candado de la llave, y después pone al día la llave.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { captureError } from '@/lib/error-tracking'
import { torneoDelOrganizador } from '@/lib/api/gestion-en-juego'
import { DECISIONES_DEL_COMITE } from '@/golf/torneo/llave'
import { decidirCruce, MENSAJES_DECIDIR } from '@/lib/data/tournaments/llave-decidir'
import { createClient as createServerClient } from '@/utils/supabase/server'

export const dynamic = 'force-dynamic'

const bodySchema = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('adjudicar'), cruceId: z.string().uuid(), decision: z.enum(DECISIONES_DEL_COMITE), ganador: z.string().uuid() }),
  z.object({ accion: z.literal('confirmar'), cruceId: z.string().uuid(), ganador: z.string().uuid() }),
  z.object({ accion: z.literal('deshacer'), cruceId: z.string().uuid() }),
])

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }
  const body = bodySchema.safeParse(raw)
  if (!body.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })

  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  const acceso = await torneoDelOrganizador(slug, user, 'groups.manage')
  if (!acceso.ok) return acceso.respuesta

  try {
    const res = await decidirCruce(acceso.svc, acceso.torneo, body.data, acceso.userId)
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
    const { ok: _ok, ...resumen } = res
    return NextResponse.json({ ok: true, ...resumen })
  } catch (err) {
    void captureError(err, { context: 'api.llave.decidir', level: 'error', meta: { slug, accion: body.data.accion, cruceId: body.data.cruceId } })
    return NextResponse.json({ error: MENSAJES_DECIDIR.error }, { status: 500 })
  }
}
