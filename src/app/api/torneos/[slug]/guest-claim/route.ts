/**
 * POST /api/torneos/[slug]/guest-claim
 *
 * Migra los datos de un jugador invitado a la cuenta recién creada.
 * Requiere autenticación (el usuario acaba de crear su cuenta) + guestId Y guestToken en el body.
 *
 * El token (HMAC del guestId, lo entrega /guest-join al dispositivo del invitado) es la
 * prueba de que el guestId es de quien reclama. Sin él, cualquier cuenta reclamaba a
 * cualquier invitado de cualquier torneo: el guestId se podía leer de la tabla players
 * con la anon key (16-oct-2026) y, una vez reclamado, la tarjeta del invitado quedaba en
 * la cuenta ajena (podía anotarle golpes y cerrarla; el invitado ya no podía anotar).
 *
 * Lo que hace:
 *   1. Busca al player con pending_user_id === guestId en este torneo
 *   2. Verifica que el player existe y que user_id es NULL (invitado)
 *   3. Actualiza user_id al usuario autenticado y limpia pending_user_id
 *   4. Actualiza el profiles.name si estaba vacío
 *   5. Lleva a su historial las tarjetas que ya tenía cerradas
 * (Todo en `reclamarJugadorInvitado`.)
 *
 * Body: { guestId: string, guestToken: string }
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { verifyGuestToken } from '@/lib/guest-token'
import { captureError } from '@/lib/error-tracking'
import { reclamarJugadorInvitado, type ResultadoDelReclamo } from '@/lib/data/tournaments/reclamar-invitado'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Motivo = Extract<ResultadoDelReclamo, { ok: false }>['motivo']
/** `error` es contrato con `GuestClaim`: con los dos 409 el teléfono olvida su sesión de invitado. */
const RECHAZOS: Record<Motivo, { status: number; error: string; message: string }> = {
  sin_torneo: { status: 404, error: 'not_found', message: 'Torneo no encontrado.' },
  sin_jugador: { status: 404, error: 'not_found', message: 'No se encontró al jugador invitado.' },
  ya_reclamado: { status: 409, error: 'already_claimed', message: 'Este jugador ya está vinculado a una cuenta.' },
  ya_inscrito: { status: 409, error: 'already_registered', message: 'Ya estás inscrito en este torneo con tu cuenta.' },
}

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  // Rate limit: 10 intentos por hora por usuario
  const rl = checkRateLimit(`guest-claim:${user.id}`, 10, 3600_000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'rate_limited', message: 'Demasiados intentos. Intenta más tarde.' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  const body = await req.json().catch(() => null)
  const guestId = body?.guestId as string | undefined
  if (!guestId || !UUID_RE.test(guestId)) {
    return NextResponse.json({ error: 'missing_guest_id', message: 'ID de invitado inválido.' }, { status: 400 })
  }
  const guestToken = typeof body?.guestToken === 'string' ? body.guestToken : ''
  if (!verifyGuestToken(guestId, guestToken)) {
    return NextResponse.json({ error: 'invalid_guest_token', message: 'No pudimos verificar tu sesión de invitado.' }, { status: 403 })
  }

  const admin = createAdminClient()

  let resultado: ResultadoDelReclamo
  try {
    resultado = await reclamarJugadorInvitado(admin, { slug: params.slug, guestId, userId: user.id })
  } catch (e) {
    // El teléfono conserva su sesión de invitado con un 500 y lo reintenta la próxima vez que abre el torneo.
    void captureError(e, { context: 'guest-claim', level: 'error' })
    return NextResponse.json(
      { error: 'claim_failed', message: 'No se pudo vincular tu cuenta. Intenta nuevamente.' },
      { status: 500 },
    )
  }
  if (!resultado.ok) {
    const { status, ...body } = RECHAZOS[resultado.motivo]
    return NextResponse.json(body, { status })
  }
  return NextResponse.json({ ok: true, playerId: resultado.playerId })
}
