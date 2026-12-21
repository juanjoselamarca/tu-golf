/**
 * POST /api/push/round-update — empuja el estado de una ronda libre a quienes
 * la siguen (app cerrada / en segundo plano).
 *
 * Body: { codigo, jugadorId? }. El servidor lee la ronda de la BD y arma la
 * notificación con la fuente única (src/lib/push/round-update.ts). Antes el
 * cliente mandaba los puntajes: llegaba un snapshot viejo con maxHole=0 y Zod lo
 * rechazaba con 400 → ningún push, nunca (inbox f6cca8e3).
 *
 * Quién puede dispararlo (quien anota en la ronda):
 *  - con sesión: creador, admin de grupo, jugador con cuenta o quien anota un equipo desde su celular (un
 *    celular por equipo, `anotadoresDeEquipos`) → si no, 403.
 *  - sin sesión (invitado; en prod 94/139 jugadores recientes no tienen cuenta):
 *    `jugadorId` de su fila en ronda_libre_jugadores — la misma prueba que usa
 *    la RPC de guardado. Sin sesión ni jugadorId → 401.
 *
 * Rate limit por usuario/IP y por ronda. El de la ronda se cobra DESPUÉS de
 * comprobar que quien pide participa en ella (lectura barata: estado +
 * participantes): un tercero con el código no puede agotar el presupuesto de
 * push del que anota (review #449 M2). Una ronda FINALIZADA no pasa por el
 * límite por ronda: el "Resultado final" no se puede perder detrás de los
 * guardados del último hoyo. El limitador es en memoria POR INSTANCIA de Vercel
 * (src/lib/rate-limit.ts); el tope real de fan-out lo pone
 * MAX_WATCHERS_PER_ROUND y el `topic` colapsa pendientes en el servicio de push.
 *
 * Respuesta 502 si el resultado final no llegó a alguien por un fallo
 * transitorio: el cliente reintenta (force) y los watchers pendientes lo
 * reciben. Con 200 el reintento no se disparaba nunca (review #449 M1).
 *
 * Una ronda en curso responde 200 con `skipped` y no empuja nada si el grupo
 * (en scramble y foursome, ningún equipo) todavía no cierra un hoyo
 * (`sin_puntajes`) o si el último hoyo cerrado ya se avisó (`hoyo_ya_avisado`):
 * un aviso por hoyo (LB Open, 10-dic-2026).
 */

import { after, NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { checkRateLimit, clientIpFrom, rateLimitHeaders } from '@/lib/rate-limit'
import { captureError } from '@/lib/error-tracking'
import { RondaCodigoSchema } from '@/lib/push/schemas'
import { loadRoundAccess, loadRoundForPush, isRoundParticipant, isRoundPlayer } from '@/lib/push/round-snapshot'
import { fetchIsRondaManager } from '@/lib/data/ronda-manager'
import { needsRetry, pushRoundUpdate } from '@/lib/push/round-update'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { avanzarLlaveTrasCerrarTarjeta } from '@/lib/data/tournaments/llave-reconciliar'

export const dynamic = 'force-dynamic'

const RoundUpdateSchema = z.object({
  codigo: RondaCodigoSchema,
  jugadorId: z.string().uuid().optional(),
})

function tooMany(rl: ReturnType<typeof checkRateLimit>) {
  return NextResponse.json({ error: 'Demasiadas solicitudes' }, { status: 429, headers: rateLimitHeaders(rl) })
}

export async function POST(request: NextRequest) {
  let userId: string | null = null
  let supabaseAuth: Awaited<ReturnType<typeof createClient>> | null = null
  try {
    supabaseAuth = await createClient()
    const { data: { user } } = await supabaseAuth.auth.getUser()
    userId = user?.id ?? null
  } catch { /* sin sesión */ }

  const rlCaller = checkRateLimit(`push-round:${userId ?? `ip:${clientIpFrom(request)}`}`, 30, 60_000)
  if (!rlCaller.allowed) return tooMany(rlCaller)

  const parsed = RoundUpdateSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }
  const { codigo, jugadorId } = parsed.data

  if (!userId && !jugadorId) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const admin = createAdminClient()

    // 1. Lectura barata (estado + participantes) → ¿puede empujar esta ronda?
    const access = await loadRoundAccess(admin, codigo)
    if (!access) {
      return NextResponse.json({ error: 'Ronda no encontrada' }, { status: 404 })
    }
    const allowed = (userId != null && isRoundParticipant(access, userId))
      || (jugadorId != null && isRoundPlayer(access, jugadorId))
      // A tournament admin with 'play.run' scores the card too: asked as the caller, only when nothing else allows it.
      || (userId != null && supabaseAuth != null && await fetchIsRondaManager(supabaseAuth, access.rondaId))
    if (!allowed) {
      return NextResponse.json({ error: 'No participas en esta ronda' }, { status: 403 })
    }

    // 2. Límite por ronda, sólo a quien participa. Una ronda finalizada no pasa
    // por el límite — el "Resultado final" no se puede perder.
    if (!esRondaCerrada(access.estado)) {
      const rlRonda = checkRateLimit(`push-round-codigo:${codigo}`, 12, 60_000)
      if (!rlRonda.allowed) return tooMany(rlRonda)
    }

    // 3. Snapshot completo (par por hoyo, equipos) y envío.
    const snapshot = await loadRoundForPush(admin, codigo, userId)
    if (!snapshot) {
      return NextResponse.json({ error: 'Ronda no encontrada' }, { status: 404 })
    }

    // La tarjeta de un cruce de una llave que se acaba de cerrar: el servidor avanza la llave DESPUÉS de responder
    // (`after`), en su propia transacción, así el aviso nunca la espera. Se agenda antes del aviso para que un aviso que
    // falla no la salte. Nunca lanza; sin match play cerrado, ni una consulta.
    const tarjeta = { rondaId: access.rondaId, formato: snapshot.formato, estado: access.estado }
    after(() => avanzarLlaveTrasCerrarTarjeta(admin, tarjeta))

    const result = await pushRoundUpdate(admin, codigo, undefined, snapshot)
    if (result.status === 'not_found') {
      return NextResponse.json({ error: 'Ronda no encontrada' }, { status: 404 })
    }
    // En curso sin puntajes: nada que contar todavía (ver shouldNotifySpectators).
    if (result.status === 'skipped') {
      return NextResponse.json({ skipped: result.reason, sent: 0, failed: 0, transientFailed: 0, cleaned: 0, finished: false })
    }
    const body = { sent: result.sent, failed: result.failed, transientFailed: result.transientFailed, cleaned: result.cleaned, finished: result.finished }
    if (needsRetry(result)) {
      return NextResponse.json({ ...body, error: 'El resultado final no llegó a todos los seguidores' }, { status: 502 })
    }
    return NextResponse.json(body)
  } catch (err) {
    void captureError(err, { context: 'push.round-update', userId, meta: { codigo } })
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}
