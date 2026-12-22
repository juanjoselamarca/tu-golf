// src/app/api/torneos/[slug]/parejas/handicap/route.ts
//
// Hándicap de pareja del comité (LB Open). Solo el organizador y solo antes de iniciar (`leerParaIniciar`).
// GET → `{ parejas: HandicapDePareja[] }`: el calculado (35/15, como lo armaría el inicio) y el del comité.
// PUT `{ grupoId, valor, esperado }` → fija (`valor` entero, en la escala del HCP visible: 0..36 a 18 hoyos, 0..18 en una copa de 9 del LB Open) o borra (`valor` null) el del comité.
//   `esperado` es el que vio el comité (null = no había): si ya no es ese, 409 y el panel recarga.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { CAMBIOS_POR_VENTANA, VENTANA_MS, MENSAJE_DEMASIADOS_CAMBIOS } from '@/lib/api/gestion-en-juego'
import { leerParaIniciar } from '@/lib/data/tournaments/leer-para-iniciar'
import { guardarHandicapDelComite, handicapsDeLasParejas } from '@/lib/data/tournaments/handicap-de-parejas'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  grupoId: z.string().uuid(),
  valor: z.number().int().nullable(),
  esperado: z.number().int().nullable(),
})

async function usuario() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const user = await usuario()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })
  const svc = createAdminClient()
  const lectura = await leerParaIniciar(svc, slug, user.id)
  if (!lectura.ok) return NextResponse.json({ error: lectura.error }, { status: lectura.status })
  try {
    return NextResponse.json({ parejas: await handicapsDeLasParejas(svc, lectura) })
  } catch (err) {
    void captureError(err, { context: 'api.parejas.handicap.get', level: 'error', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo calcular el hándicap de las parejas. Intenta de nuevo.' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const user = await usuario()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  const rl = checkRateLimit(`hcp-pareja:${user.id}`, CAMBIOS_POR_VENTANA, VENTANA_MS)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: MENSAJE_DEMASIADOS_CAMBIOS },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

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
  const res = await guardarHandicapDelComite(svc, lectura, parsed.data)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
  return NextResponse.json({ comite: res.comite })
}
