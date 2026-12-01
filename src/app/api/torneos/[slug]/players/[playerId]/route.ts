// src/app/api/torneos/[slug]/players/[playerId]/route.ts
//
// PATCH: el admin asigna (o limpia) el tee_id de un jugador inscrito en un torneo.
// Bug #6 inbox 25-may.
//
// DELETE: con el torneo EN JUEGO, el organizador borra a un inscrito sin golpes (#814 · PR3, D1). Con golpes la
// respuesta es 409 `borrar-con-golpes` y ofrece retirarlo (WD). Antes de iniciar, el panel borra por su camino.
// Body: `{ desde, confirmado? }` (ver PUT .../grupo).
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { colocarInscrito } from '@/lib/data/tournaments/colocarInscrito'
import { alinearTeeYRefijarDelInscrito, avisoDeTablaDeSi, contextoTeesDelTorneo } from '@/lib/data/tournaments/tabla-si-del-match'
import { respuestaDeColocar, torneoDelOrganizador } from '@/lib/api/gestion-en-juego'
import { createClient as createSessionClient } from '@/utils/supabase/server'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  tee_id: z.string().uuid().nullable(),
})

async function getAuthUser() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) => {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options as Parameters<typeof cookieStore.set>[2])
            )
          } catch {}
        },
      },
    }
  )
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

export async function PATCH(
  req: Request,
  props: { params: Promise<{ slug: string; playerId: string }> }
) {
  const params = await props.params
  // Auth: user must be logged in
  const user = await getAuthUser()
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  // Rate limit: 30 tee assignments per hour per organizer
  const rl = checkRateLimit(`tee-assign:${user.id}`, 30, 60 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'rate_limited' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_body', detail: parsed.error.flatten() },
      { status: 400 }
    )
  }

  const { tee_id } = parsed.data
  const supabase = createAdminClient()

  // Auth: verify user is the tournament organizer
  const { data: t, error: errT } = await supabase
    .from('tournaments')
    .select('id, course_id, organizer_id')
    .eq('slug', params.slug)
    .single()
  if (errT || !t) {
    void captureError(errT ?? new Error('tournament_not_found'), {
      context: 'api.players.patch_tee.tournament_lookup',
      meta: { slug: params.slug, playerId: params.playerId },
    })
    return NextResponse.json({ error: 'tournament_not_found' }, { status: 404 })
  }
  if ((t as { organizer_id: string }).organizer_id !== user.id) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  // Verify player belongs to this tournament
  const { data: player, error: errP } = await supabase
    .from('players')
    .select('id')
    .eq('id', params.playerId)
    .eq('tournament_id', (t as { id: string }).id)
    .single()
  if (errP || !player) {
    return NextResponse.json({ error: 'player_not_in_tournament' }, { status: 404 })
  }

  // Si tee_id NO es null, validar que sea de la cancha del torneo o de su variante de género (LB-24: FedeGolf
  // publica DAMAS y VARONES como cartas hermanas; «rojo · Damas» es un tee válido del torneo).
  if (tee_id !== null) {
    const { data: ct, error: errCt } = await supabase
      .from('course_tees')
      .select('course_id')
      .eq('id', tee_id)
      .single()
    if (errCt || !ct) {
      return NextResponse.json({ error: 'tee_not_found' }, { status: 404 })
    }
    const courseId = (t as { course_id: string | null }).course_id
    if ((ct as { course_id: string }).course_id !== courseId) {
      let delTorneo = false
      try {
        delTorneo = (await contextoTeesDelTorneo(supabase, courseId, null)).cartaPorTee.has(tee_id)
      } catch (err) {
        void captureError(err, { context: 'api.players.patch_tee.hermanos', meta: { playerId: params.playerId, tee_id } })
        return NextResponse.json({ error: 'update_failed' }, { status: 500 })
      }
      if (!delTorneo) return NextResponse.json({ error: 'tee_belongs_to_other_course' }, { status: 409 })
    }
  }

  const { error: errU } = await supabase
    .from('players')
    .update({ tee_id })
    .eq('id', params.playerId)
    .eq('tournament_id', (t as { id: string }).id)

  if (errU) {
    void captureError(errU, {
      context: 'api.players.patch_tee.update',
      meta: { playerId: params.playerId, tee_id },
    })
    return NextResponse.json(
      { error: 'update_failed', detail: errU.message },
      { status: 500 }
    )
  }

  // El tee define la carta (y el género) del jugador: puede cambiar la tabla de SI de su match (LB-22).
  // En juego, la fila de su tarjeta pasa al tee nuevo ANTES de re-fijar la tabla de SI (Fable #950 P1-2).
  const tabla = await alinearTeeYRefijarDelInscrito(supabase, params.playerId)
  return NextResponse.json({ ok: true, ...avisoDeTablaDeSi(tabla) })
}

const deleteSchema = z.object({
  desde: z.string().uuid().nullable(),
  confirmado: z.boolean().optional(),
})

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ slug: string; playerId: string }> },
) {
  const { slug, playerId } = await params
  if (!z.string().uuid().safeParse(playerId).success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }
  const body = deleteSchema.safeParse(raw)
  if (!body.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })

  const supabase = await createSessionClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  const acceso = await torneoDelOrganizador(slug, user)
  if (!acceso.ok) return acceso.respuesta

  const res = await colocarInscrito(acceso.svc, acceso.torneo, playerId, null, {
    desde: body.data.desde,
    confirmado: body.data.confirmado === true,
  })
  return respuestaDeColocar(res)
}
