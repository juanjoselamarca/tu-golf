// src/app/api/torneos/[slug]/edicion/route.ts
//
// PATCH — «Editar torneo». Antes el formulario escribía directo en `tournaments` desde el navegador: no había dónde
// aplicar el gate de plan de la modalidad (neto de Match Play/Stableford/Best Ball es Pro, `checkModoAccess`), que
// solo vale en el servidor. La lógica (qué columnas, guard de estado, tees de la cancha nueva) vive en
// `guardarEdicionDelTorneo`; acá solo sesión, permiso, plan y la traducción a HTTP.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { checkModoAccess } from '@/golf/billing/require-feature'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { denyWithoutPermission } from '@/lib/api/tournament-access'
import { resolveFormatoJuego } from '@/golf/formats'
import { DESEMPATES } from '@/golf/core/desempate'
import { modoDeJuego } from '@/golf/core/rules'
import { MOTIVO_FIJO_POR_TARJETAS, MOTIVO_PRIMERA_SALIDA_CON_SALIDAS } from '@/golf/torneo/edicion-del-torneo'
import { PRIMERA_SALIDA_RE } from '@/golf/torneo/salidas'
import { MENSAJE_CAMBIO_DE_ESTADO } from '@/lib/data/tournaments/editar-torneo'
import { guardarEdicionDelTorneo, type ResultadoDeGuardarEdicion } from '@/lib/data/tournaments/guardar-edicion-del-torneo'
import { leerConColumnaOpcional } from '@/lib/data/pg-errors'
import { esPortadaMostrable } from '@/lib/eventos/galeria-de-portada'

export const dynamic = 'force-dynamic'

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const bodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  courseId: z.string().uuid(),
  format: z.string().min(1).max(40),
  modo: z.enum(['gross', 'neto']),
  holeCount: z.number().int().min(1).max(36),
  hoyoInicio: z.number().int().nullable(),
  // El mismo predicado que la ficha: un enlace que no se pintaría no se guarda.
  coverImageUrl: z.string().max(2000).nullable().refine((v) => v === null || esPortadaMostrable(v)),
  dateStart: fecha,
  equipos: z.array(z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(60) })).max(8).optional(),
  /** Viaja siempre que el control se ve (el cliente lo manda idempotente); la opción válida y el estado los revisa `guardarEdicionDelTorneo`. */
  hcpPct: z.number().int().optional(),
  /** La primera salida («HH:MM» o null): la misma regla que el borrador y el CHECK de `tournaments.first_tee_time`. */
  firstTeeTime: z.string().regex(PRIMERA_SALIDA_RE).nullable().optional(),
  /** Tabla Stableford propia o null (= la oficial). La forma y el formato los revisa `guardarEdicionDelTorneo`. */
  stablefordPoints: z.unknown().optional(),
  /** «Si hay empate»: el formato y el estado los revisa `guardarEdicionDelTorneo`. */
  desempate: z.enum(DESEMPATES).optional(),
  candados: z.object({ estructuraBloqueada: z.boolean(), canchaBloqueada: z.boolean() }),
})

const RESPUESTA: Record<Exclude<ResultadoDeGuardarEdicion['estado'], 'ok' | 'dato-invalido'>, { status: number; message: string }> = {
  'cambio-de-estado': { status: 409, message: MENSAJE_CAMBIO_DE_ESTADO },
  'con-golpes': { status: 409, message: 'Ya hay golpes anotados: el formato, los hoyos, la modalidad, el hándicap de juego y la cancha quedan fijos. Recarga la página.' },
  'formato-invalido': { status: 400, message: 'Ese formato no se puede elegir para este torneo.' },
  'hcp-pct-fijo': { status: 409, message: 'El torneo ya empezó: el hándicap de juego queda fijo. Recarga la página.' },
  'desempate-fijo': { status: 409, message: 'El torneo ya está cerrado: su resultado queda fijo. Recarga la página.' },
  // Un inicio que falló a medias dejó tarjetas armadas: lo que heredaron queda fijo (mismo texto que la pantalla).
  // Una pestaña abierta antes del inicio fallido sigue ofreciendo los campos: recargar la deja al día.
  'con-tarjetas': { status: 409, message: `${MOTIVO_FIJO_POR_TARJETAS} Recarga la página.` },
  // No se pudo leer si hay tarjetas o salidas: no se escribió nada y reintentar es seguro.
  'tarjetas-sin-leer': { status: 500, message: 'No se guardó: no pudimos revisar los grupos del torneo. Intenta de nuevo.' },
  // Una pestaña abierta antes de armar las salidas: la primera salida ya no se cambia (mismo texto que la pantalla).
  'salidas-armadas': { status: 409, message: `${MOTIVO_PRIMERA_SALIDA_CON_SALIDAS} Recarga la página.` },
  rechazado: { status: 500, message: 'No se guardó. Revisa tu señal e intenta de nuevo.' },
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const rl = checkRateLimit(`editar-torneo:${user.id}`, 30, 60 * 60 * 1000)
  if (!rl.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: rateLimitHeaders(rl) })

  let raw: unknown
  try { raw = await req.json() } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }) }
  const parsed = bodySchema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: 'invalid_body', detail: parsed.error.flatten() }, { status: 400 })
  const { candados, ...edicion } = parsed.data

  const admin = createAdminClient()
  // Con `bracket_mode` si la base la tiene (sin la columna, ningún torneo tiene llave).
  const { data: t, error: errT } = await leerConColumnaOpcional(
    (cols) => admin.from('tournaments').select(cols).eq('slug', slug).maybeSingle(),
    'id, organizer_id, status, format, formato_juego, modo_juego, course_id, total_rounds, date_end',
    'bracket_mode',
  )
  if (errT || !t) return NextResponse.json({ error: 'tournament_not_found' }, { status: 404 })
  const torneo = t as unknown as {
    id: string; organizer_id: string; status: string | null; format: string; formato_juego: string | null; modo_juego: string | null
    course_id: string | null; total_rounds: number | null; date_end: string | null; bracket_mode?: string | null
  }
  const denied = await denyWithoutPermission(admin, torneo, user.id, 'tournament.edit', { context: 'api.torneo.edicion.access' })
  if (denied) return denied

  const formatoAntes = resolveFormatoJuego(torneo)
  // Gate de plan, como al crear: solo si cambia lo que decide el plan (formato o modalidad). Un torneo neto que ya
  // existía no se bloquea por cambiarle el nombre. El plan que manda es el del dueño (un admin gasta el suyo).
  const cambiaElJuego = edicion.format !== formatoAntes || edicion.modo !== modoDeJuego(torneo.modo_juego)
  if (!candados.estructuraBloqueada && cambiaElJuego) {
    const rechazo = await checkModoAccess(admin, torneo.organizer_id, edicion.format, edicion.modo)
    if (rechazo) return NextResponse.json(rechazo.body, { status: rechazo.status })
  }

  const r = await guardarEdicionDelTorneo(admin, torneo.id, edicion, candados, {
    format: formatoAntes, course_id: torneo.course_id, total_rounds: torneo.total_rounds, date_end: torneo.date_end,
    status: torneo.status, modo_juego: torneo.modo_juego, bracket_mode: torneo.bracket_mode ?? null,
  })
  if (r.estado === 'ok') return NextResponse.json({ ok: true, teesSinEquivalente: r.teesSinEquivalente })
  if (r.estado === 'dato-invalido') return NextResponse.json({ error: r.estado, message: r.mensaje }, { status: 400 })
  const { status, message } = RESPUESTA[r.estado]
  const tees = r.estado === 'rechazado' && r.teesSinEquivalente !== undefined ? { teesSinEquivalente: r.teesSinEquivalente } : {}
  return NextResponse.json({ error: r.estado, message, ...tees }, { status })
}
