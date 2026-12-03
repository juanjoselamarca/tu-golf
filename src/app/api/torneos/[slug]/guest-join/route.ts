/**
 * POST /api/torneos/[slug]/guest-join
 *
 * Inscripción de un jugador invitado (sin cuenta) a un torneo.
 * No requiere autenticación — esa es la razón de ser del guest scoring.
 *
 * Body: { guestId: string, name: string, handicap?: number, teeId?: string, guestToken?: string, guestProof?: string }
 *
 * Si ese guestId ya tiene jugador, reemitir el token exige probar que el dispositivo es su dueño
 * (si no, el endpoint reparte el token de cualquier invitado a quien adivine o lea su guestId):
 * con el `guestToken` que ya tenía, o con la `guestProof` de la que se derivó el guestId
 * (`@/lib/guest-identity`), que el teléfono guarda antes de inscribirse y no se pierde con la respuesta.
 *
 * Retorna:
 *  - 200 { ok, playerId, guestToken } → inscripción exitosa
 *  - 403 guest_access_lost → el guestId ya está inscrito en ESTE torneo y no vino token ni prueba:
 *    el cliente NO se inscribe de nuevo con otro guestId (sería la misma persona dos veces)
 *  - 403 guest_token_required → el guestId tiene jugador en OTRO torneo y no vino token ni prueba
 *  - 400/409/404 → errores de validación / ya inscrito / torneo no encontrado
 *
 * El `guestToken` es un HMAC firmado del guestId que el cliente guarda en
 * localStorage y envía como `x-guest-token` en cada request de scoring.
 */

import { NextRequest, NextResponse } from 'next/server'
import { MENSAJE_NOMBRE_INVITADO_INVALIDO, nombreDeInvitadoValido } from '@/lib/inscripcion/nombre-invitado'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { alinearTeeYRefijarDelInscrito } from '@/lib/data/tournaments/tabla-si-del-match'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { enrollPlayer } from '@/lib/data/tournaments/enrollPlayer'
import { signGuestToken, verifyGuestToken } from '@/lib/guest-token'
import { pruebaDeInvitadoValida } from '@/lib/guest-identity'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { esIndiceDeHandicapValido, MENSAJE_INDICE_FUERA_DE_RANGO } from '@/golf/handicap-index-range'
import { MENSAJE_TEE_AJENO, validarTeeDelTorneo, type ValidacionDeTee } from '@/lib/data/tournaments/tee-del-inscrito'
import { captureError } from '@/lib/error-tracking'

export const dynamic = 'force-dynamic'

// UUID v4 regex (loose — acepta mayúsculas/minúsculas)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  // Rate limit: 10 joins/min por IP
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers.get('x-real-ip')
    || 'unknown'
  const rl = checkRateLimit(`guest-join:${ip}`, 10, 60_000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'rate_limited', message: 'Demasiadas solicitudes. Espera un momento.' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  const body = await req.json().catch(() => null)
  if (!body) {
    return NextResponse.json({ error: 'invalid_body', message: 'Cuerpo inválido.' }, { status: 400 })
  }

  const { guestId, name, handicap, teeId: teeDelCliente, guestToken: guestTokenDelCliente, guestProof, soloRecuperar } = body as {
    guestId?: string
    name?: string
    handicap?: number
    /** Tee de salida elegido. Opcional (clientes viejos no lo mandan): sin él hereda el del torneo. */
    teeId?: unknown
    guestToken?: string
    guestProof?: unknown
    /** "Recuperar mi tarjeta" del scorer: reemitir el token del ya inscrito, NUNCA inscribir. */
    soloRecuperar?: unknown
  }

  // Validaciones
  if (!guestId || !UUID_RE.test(guestId)) {
    return NextResponse.json({ error: 'invalid_guest_id', message: 'ID de invitado inválido.' }, { status: 400 })
  }
  if (!nombreDeInvitadoValido(name)) {
    return NextResponse.json({ error: 'invalid_name', message: MENSAJE_NOMBRE_INVITADO_INVALIDO }, { status: 400 })
  }
  // El índice es opcional, pero si viene tiene que ser real: entra directo al
  // neto del leaderboard (un "185" tipeado por 18.5 ganaba el torneo).
  if (handicap != null && !esIndiceDeHandicapValido(handicap)) {
    return NextResponse.json({ error: 'invalid_handicap', message: MENSAJE_INDICE_FUERA_DE_RANGO }, { status: 400 })
  }

  const admin = createAdminClient()

  // Buscar torneo por slug
  const { data: tournament, error: torneoError } = await admin
    .from('tournaments')
    .select('id, status, date_start, date_end, course_id')
    .eq('slug', params.slug)
    .maybeSingle()
  // "No pude preguntar" no es "no existe": 5xx reintentable (el scorer dice «Intenta de nuevo», no «no se pudo»).
  if (torneoError) return lecturaFallida(torneoError, 'guest-join.torneo')

  if (!tournament) {
    return NextResponse.json({ error: 'not_found', message: 'Torneo no encontrado.' }, { status: 404 })
  }

  // Posesión del guestId: su token, o la prueba de la que se derivó (sobrevive a una respuesta perdida).
  const tokenValido = (typeof guestTokenDelCliente === 'string' && verifyGuestToken(guestId, guestTokenDelCliente))
    || await pruebaDeInvitadoValida(guestId, guestProof)

  const teeId = teeDelCliente == null ? null : String(teeDelCliente)
  // Un ya inscrito que manda otro tee (reintento tras una respuesta perdida): si no tenía ninguno y el torneo no ha
  // empezado, se guarda; si tenía, sigue con el suyo, que el comité pudo haber corregido. Si no queda el que tocó, se
  // avisa (el cliente muestra `teeSinGuardar`).
  const avisoDeTee = async (inscrito: { id: string; tee_id: string | null }): Promise<{ teeSinGuardar?: true }> => {
    if (teeId === null || inscrito.tee_id === teeId) return {}
    if (inscrito.tee_id === null && torneoSinEmpezar(tournament.status)) {
      try {
        if (await validarTeeDelTorneo(admin, tournament.course_id, teeId) === 'ok') {
          // Si el comité le puso uno entre medio, no hay fila que tocar: queda el del comité y se avisa.
          const { data, error } = await admin.from('players').update({ tee_id: teeId })
            .eq('id', inscrito.id).is('tee_id', null).select('id')
          if (error) throw error
          if (data?.length !== 1) return { teeSinGuardar: true }
          // Si el torneo se inició entre medio y ya tiene tarjeta, que la tarjeta juegue desde el mismo tee.
          await alinearTeeYRefijarDelInscrito(admin, inscrito.id)
          return {}
        }
      } catch (err) {
        void captureError(err, { context: 'guest-join.tee-del-reintento', level: 'error', meta: { playerId: inscrito.id, teeId } })
      }
    }
    return { teeSinGuardar: true }
  }

  // Verificar si este guestId ya está inscrito en este torneo
  const { data: existing, error: yaInscritoError } = await admin
    .from('players')
    .select('id, tee_id')
    .eq('tournament_id', tournament.id)
    .eq('pending_user_id', guestId)
    .maybeSingle()
  // Sin esta guarda, un error se leía como "no inscrito": «Recuperar mi tarjeta» respondía 404 not_registered (el
  // invitado oía «muéstrale tu tarjeta al organizador») y la inscripción normal creaba OTRO jugador.
  if (yaInscritoError) return lecturaFallida(yaInscritoError, 'guest-join.ya-inscrito')

  if (existing) {
    // Ya inscrito. Reemitir el token exige PROBAR que este dispositivo es el dueño de la
    // inscripción: antes se firmaba uno para cualquier guestId ya inscrito, sin auth y sin
    // prueba de posesión, así que el endpoint era un oráculo de tokens — con un guestId
    // (legible por anon en players.pending_user_id hasta la migración de #566) cualquiera
    // obtenía el token del invitado, anotaba sus golpes por /api/game y reclamaba su
    // jugador con una cuenta propia. El token sólo se firma de nuevo para quien ya lo tiene.
    if (!tokenValido) return accesoPerdido()
    return NextResponse.json({
      ok: true,
      playerId: existing.id,
      ...(await avisoDeTee(existing)),
      guestToken: signGuestToken(guestId),
      alreadyRegistered: true,
    })
  }

  // La recuperación desde el scorer no inscribe: si este guestId no está en el torneo, no hay tarjeta que
  // recuperar (inscribirlo crearía OTRO jugador).
  if (soloRecuperar === true) {
    return NextResponse.json({ error: 'not_registered', message: 'Este teléfono no tiene una inscripción en este torneo.' }, { status: 404 })
  }

  // El token firma sólo el guestId, no el torneo: inscribir un guestId ajeno en OTRO torneo
  // abierto devolvía su token y con él se anotaba y reclamaba en el torneo original. Un
  // guestId que ya tiene jugador en cualquier torneo exige el mismo token que la reemisión.
  if (!tokenValido) {
    const { data: enOtroTorneo, error: lookupError } = await admin
      .from('players')
      .select('id')
      .eq('pending_user_id', guestId)
      .limit(1)
      .maybeSingle()
    if (lookupError) return lecturaFallida(lookupError, 'guest-join.lookup')
    if (enOtroTorneo) return tokenRequerido()
  }

  // El tee se valida ANTES de inscribir: uno ajeno a la cancha no deja un inscrito a medias.
  if (teeId !== null) {
    let validacion: ValidacionDeTee
    try {
      validacion = await validarTeeDelTorneo(admin, tournament.course_id, teeId)
    } catch (err) {
      return lecturaFallida(err, 'guest-join.tee')
    }
    if (validacion !== 'ok') return NextResponse.json({ error: 'invalid_tee', message: MENSAJE_TEE_AJENO }, { status: 400 })
  }

  // Inscribir como invitado
  const result = await enrollPlayer(admin, {
    tournamentId: tournament.id,
    torneo: tournament,
    identity: { kind: 'guest', guestName: name.trim() },
    handicapAtRegistration: handicap ?? null,
    // Sin perfil no hay género: null (el motor no desambigua el tee).
    genero: null,
    enforceStatusGate: true,
  })

  if (!result.ok) {
    const status =
      result.reason === 'already_registered' ? 409
        : result.reason === 'not_inscribible' ? 409
          : result.reason === 'tournament_full' ? 409
            : 400
    return NextResponse.json({ error: result.reason, message: result.message }, { status })
  }

  // Actualizar el pending_user_id del player recién creado con el guestId del cliente
  // (el RPC usa gen_random_uuid() — necesitamos el guestId del cliente para linkear)
  const vincular = (valores: { pending_user_id: string; tee_id?: string }) =>
    admin.from('players').update(valores).eq('id', result.playerId)
  let { error: linkError } = await vincular(teeId === null ? { pending_user_id: guestId } : { pending_user_id: guestId, tee_id: teeId })
  // Con tee y un error que no es el doble submit: se reintenta solo el vínculo. El tee no puede costarle la entrada
  // al invitado (queda con el del torneo y el organizador lo puede cambiar en el panel).
  let teeSinGuardar = false
  if (linkError && teeId !== null && linkError.code !== '23505') {
    teeSinGuardar = true
    void captureError(linkError, { context: 'guest-join.tee-sin-guardar', level: 'error', meta: { playerId: result.playerId, teeId } })
    linkError = (await vincular({ pending_user_id: guestId })).error
  }

  if (linkError) {
    // Sin el vínculo, el token de abajo no apunta a ningún jugador: el invitado entraba al
    // scorer sin poder anotar, y al reintentar (no lo encuentra por guestId) se inscribía
    // OTRA vez → nombre duplicado en el leaderboard. Se deshace la inscripción (rounds cae
    // por ON DELETE CASCADE) para que el reintento parta limpio.
    const { error: undoError } = await admin.from('players').delete().eq('id', result.playerId)
    if (undoError) {
      // Quedó un jugador sin vínculo: que se vea, para limpiarlo a mano.
      void captureError(undoError, {
        context: 'guest-join.undo',
        level: 'error',
        meta: { playerId: result.playerId, tournamentId: tournament.id },
      })
    }

    // 23505 = el guestId ya está vinculado: un doble submit (el cliente reintentó mientras la
    // primera request seguía viva) ganó la carrera. El invitado SÍ quedó inscrito con ese
    // jugador: se responde como "ya inscrito" en vez de pedirle que reintente.
    if (linkError.code === '23505') {
      const { data: ganador } = await admin
        .from('players')
        .select('id, tee_id')
        .eq('tournament_id', tournament.id)
        .eq('pending_user_id', guestId)
        .maybeSingle()
      if (ganador) {
        return NextResponse.json({
          ok: true,
          playerId: ganador.id,
          ...(await avisoDeTee(ganador)),
          guestToken: signGuestToken(guestId),
          alreadyRegistered: true,
        })
      }
    }

    void captureError(linkError, { context: 'guest-join.link', level: 'error' })
    return NextResponse.json(
      { error: 'link_failed', message: 'No se pudo completar la inscripción. Intenta nuevamente.' },
      { status: 500 },
    )
  }

  const guestToken = signGuestToken(guestId)
  return NextResponse.json({ ok: true, playerId: result.playerId, guestToken, ...(teeSinGuardar ? { teeSinGuardar } : {}) })
}

/**
 * El guestId ya tiene jugador en ESTE torneo y no se probó su posesión: un token de antes de rotar el secret,
 * o un cliente viejo (anterior a la prueba). No se firma token (sería un oráculo) ni se inscribe otro.
 *
 * Ojo: el cliente actual casi nunca llega acá con un guestId viejo SIN token: `obtenerOCrearIdentidadInvitado`
 * lo reemplaza por una identidad con prueba, y si ese guestId viejo ya tenía jugador (respuesta perdida antes
 * del #833) la identidad nueva se inscribe aparte: un posible duplicado que el organizador borra. Trade-off
 * aceptado (decisión CTO, #833 v2) frente a dejar al teléfono sin anotar.
 */
function accesoPerdido() {
  return NextResponse.json(
    {
      error: 'guest_access_lost',
      message: 'Ya estás inscrito en este torneo, pero este teléfono perdió el acceso a tu tarjeta. Pídele al organizador que anote tus golpes.',
    },
    { status: 403 },
  )
}

function tokenRequerido() {
  return NextResponse.json(
    {
      error: 'guest_token_required',
      message: 'Esa inscripción es de otro dispositivo. Pide el enlace del torneo y entra como invitado nuevo.',
    },
    { status: 403 },
  )
}

/**
 * Una lectura de la base falló: no se sabe si el torneo o la inscripción existen. 500 reintentable (la pantalla de
 * inscripción muestra el mensaje; «Recuperar mi tarjeta» dice «Intenta de nuevo»). Nunca 404 ni inscribir a ciegas.
 */
function lecturaFallida(error: unknown, context: string) {
  void captureError(error, { context, level: 'error' })
  return NextResponse.json(
    { error: 'lookup_failed', message: 'No se pudo completar la inscripción. Intenta nuevamente.' },
    { status: 500 },
  )
}
