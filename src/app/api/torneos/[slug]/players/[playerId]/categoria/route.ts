// src/app/api/torneos/[slug]/players/[playerId]/categoria/route.ts
//
// PUT — El organizador cambia la categoría de un inscrito desde el panel. En una copa (LB Open) la categoría es el
// lado del jugador (Junior/Senior): quien se inscribió por link llega sin categoría y la copa no tiene marcador.
// Body: `{ category_id }` (uuid de una categoría del torneo, o null para quitarla).
//
// Auth: sesión + organizer_id del torneo. Escribe con service role (`asignarCategoriaInscrito`). Después alinea el
// tee de su tarjeta y re-fija la tabla de SI, porque la categoría también define el tee por defecto.

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { isUuid } from '@/lib/uuid'
import { asignarCategoriaInscrito } from '@/lib/data/tournaments/categoria-inscrito'
import { alinearTeeYRefijarDelInscrito, avisoDeTablaDeSi } from '@/lib/data/tournaments/tabla-si-del-match'

export const dynamic = 'force-dynamic'

const NO_ENCONTRADO = 'Jugador no encontrado en este torneo'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; playerId: string }> },
) {
  const { slug, playerId } = await params
  if (!isUuid(playerId)) return NextResponse.json({ error: NO_ENCONTRADO }, { status: 404 })

  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  let categoryId: string | null
  try {
    const body = (await request.json()) as unknown
    const v = body && typeof body === 'object' && 'category_id' in body ? (body as { category_id: unknown }).category_id : undefined
    if (v !== null && !(typeof v === 'string' && isUuid(v))) throw new Error('body')
    categoryId = v
  } catch {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }

  // Holgado: asignar los lados de una copa entera son decenas de cambios; solo frena un bucle.
  const rl = checkRateLimit(`categoria-inscrito:${user.id}`, 120, 10 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Demasiados cambios seguidos. Espera unos minutos y vuelve a intentar.' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  const svc = createAdminClient()
  const { data: torneo, error } = await svc.from('tournaments').select('id, organizer_id').eq('slug', slug).maybeSingle()
  if (error) return NextResponse.json({ error: 'No se pudo leer el torneo. Intenta de nuevo.' }, { status: 500 })
  if (!torneo) return NextResponse.json({ error: 'Torneo no encontrado' }, { status: 404 })
  if ((torneo as { organizer_id: string }).organizer_id !== user.id) {
    return NextResponse.json({ error: 'Solo el organizador puede cambiar la categoría' }, { status: 403 })
  }

  const res = await asignarCategoriaInscrito(svc, (torneo as { id: string }).id, playerId, categoryId)
  if (res === 'ok') {
    // La categoría es un eslabón del tee (`categories.default_tee_color`): sin tee propio, el jugador puede cambiar
    // de tee y de género, y con eso la tabla de SI de su match. En juego, igual que al cambiar el tee (LB-24).
    const tabla = await alinearTeeYRefijarDelInscrito(svc, playerId)
    return NextResponse.json({ ok: true, ...avisoDeTablaDeSi(tabla) })
  }
  if (res === 'no_inscrito') return NextResponse.json({ error: NO_ENCONTRADO }, { status: 404 })
  if (res === 'categoria_ajena') return NextResponse.json({ error: 'Esa categoría no es de este torneo' }, { status: 409 })
  return NextResponse.json({ error: 'No se pudo guardar la categoría. Intenta de nuevo.' }, { status: 500 })
}
