// src/app/api/torneos/[slug]/players/route.ts
//
// POST — el ORGANIZADOR inscribe un jugador (registrado o invitado) al torneo.
// Antes esto lo hacía el cliente con supabase.from() directo (hook usePlayers),
// sin validar el cupo ni el organizador. Ahora pasa por la fuente única
// `enrollPlayer`, que valida el cupo server-side en TODOS los caminos.
//
// Política de cupo ("bloquear + ampliar", PM 2026-07-09): si el torneo está
// lleno, el alta se RECHAZA (409 tournament_full). El organizador amplía el
// cupo con PATCH /api/torneos/[slug]/cupo.
//
// `groupId` (opcional, solo con el torneo EN JUEGO, #814 · PR3): tras inscribirlo, lo asigna a ese grupo con
// `colocarInscrito` (mismas reglas que PUT .../players/[playerId]/grupo; `confirmado` si el grupo ya anotó golpes).
// Antes de inscribir valida el grupo (`prechequearAltaConGrupo`): lo evitable es 409 sin alta. Si aun así la asignación
// falla (el hándicap real del equipo, una tarjeta con timba o una carrera: otro cambio llenó el grupo o anotó entre
// medio), responde 207: el jugador quedó inscrito SIN
// grupo y el cuerpo trae `playerId` y el motivo. Lo que sigue es PUT .../players/[playerId]/grupo con ese `playerId`
// (`desde: null`); NUNCA repetir el POST, que lo inscribiría dos veces o fallaría por ya inscrito.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { enrollPlayer } from '@/lib/data/tournaments/enrollPlayer'
import { resolverCourseHandicap } from '@/golf/core/course-handicap'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { captureError } from '@/lib/error-tracking'
import { denyWithoutPermission } from '@/lib/api/tournament-access'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { courseDataDeInscripcion, esIndiceDeHandicapValido, MENSAJE_INDICE_FUERA_DE_RANGO } from '@/golf/handicap-index-range'
import { colocarInscrito, prechequearAltaConGrupo } from '@/lib/data/tournaments/colocarInscrito'
import { avisoDeTablaDeSi, alinearTeeYRefijarDelInscrito } from '@/lib/data/tournaments/tabla-si-del-match'
import { mensajeDeTeeInvalido, validarTeeDelTorneo, type ValidacionDeTee } from '@/lib/data/tournaments/tee-del-inscrito'
import { cuerpoDeColocarFallido, leerTorneoParaColocar, respuestaDeColocar } from '@/lib/api/gestion-en-juego'

export const dynamic = 'force-dynamic'

const bodySchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('registered'),
    userId: z.string().uuid(),
    /** Tee de salida elegido (LB Open: el comité lo elige también para el que tiene cuenta). Opcional, como el del invitado. */
    teeId: z.string().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    groupId: z.string().uuid().optional(),
    confirmado: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal('guest'),
    guestName: z.string().trim().min(1).max(120),
    handicapIndex: z.number().finite().nullable(),
    /** Tee de salida elegido. Opcional: sin él hereda el de su categoría o el del torneo. */
    teeId: z.string().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    groupId: z.string().uuid().optional(),
    confirmado: z.boolean().optional(),
  }),
])

/** Altas de jugadores por hora por organizador (ver el comentario en POST). */
const ALTAS_POR_HORA_POR_ORGANIZADOR = 200

function httpStatusFor(reason: string): number {
  switch (reason) {
    case 'tournament_full':
    case 'already_registered':
    case 'not_inscribible':
      return 409
    case 'forbidden':
      return 403
    default:
      return 400
  }
}

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  // Tope por organizador: 200 altas por hora. "Agregar varios" (usePlayers →
  // inscribirBatch) llama esta ruta UNA vez por jugador; con 20/h un torneo de
  // 30 inscritos fallaba desde el jugador 21. 200 cubre un torneo grande (y sus
  // correcciones) y sigue frenando un bucle o un abuso. La ruta exige ser el
  // organizador del torneo (403 más abajo), así que el tope no es la barrera.
  const rl = checkRateLimit(`enroll-player:${user.id}`, ALTAS_POR_HORA_POR_ORGANIZADOR, 60 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'rate_limited', detail: 'Demasiados intentos. Intenta más tarde.' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const parsed = bodySchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_body', detail: parsed.error.flatten() },
      { status: 400 }
    )
  }
  const body = parsed.data
  if (body.mode === 'guest' && body.handicapIndex != null && !esIndiceDeHandicapValido(body.handicapIndex)) {
    return NextResponse.json(
      { error: 'invalid_handicap', message: MENSAJE_INDICE_FUERA_DE_RANGO },
      { status: 400 }
    )
  }

  const admin = createAdminClient()

  // Cargar torneo + cancha y verificar que el usuario tiene players.manage.
  const { data: t, error: errT } = await admin
    .from('tournaments')
    .select(
      'id, status, date_start, date_end, organizer_id, course_id, hcp_calc_mode, courses(slope_rating, course_rating, par_total)'
    )
    .eq('slug', params.slug)
    .single()
  if (errT || !t) {
    return NextResponse.json({ error: 'tournament_not_found' }, { status: 404 })
  }
  const tournament = t as unknown as {
    id: string
    status: string
    date_start: string | null
    date_end: string | null
    organizer_id: string
    course_id: string | null
    hcp_calc_mode: string | null
    courses: { slope_rating: number | null; course_rating: number | null; par_total: number | null } | null
  }
  const denied = await denyWithoutPermission(admin, tournament, user.id, 'players.manage', { context: 'api.players.post.access' })
  if (denied) return denied

  // El tee se valida ANTES de inscribir: uno ajeno a la cancha no deja un inscrito a medias.
  const teeId = body.teeId ?? null
  if (teeId !== null) {
    let validacion: ValidacionDeTee
    try {
      validacion = await validarTeeDelTorneo(admin, tournament, teeId)
    } catch (err) {
      void captureError(err, { context: 'api.organizador.players.validar_tee', meta: { slug: params.slug, teeId } })
      return NextResponse.json({ error: 'lookup_failed', message: 'No se pudo revisar el tee. Intenta de nuevo.' }, { status: 500 })
    }
    if (validacion !== 'ok') return NextResponse.json({ error: 'invalid_tee', message: mensajeDeTeeInvalido(validacion) }, { status: 400 })
  }

  // Con grupo: ANTES de inscribir se valida todo lo que se sabe sin el jugador (torneo en juego de una ronda, grupo
  // del torneo con tarjeta abierta, match play o equipo lleno, golpes sin confirmar): 409 sin crear un inscrito suelto.
  const torneoParaColocar = body.groupId ? await leerTorneoParaColocar(admin, params.slug) : null
  if (body.groupId) {
    if (torneoParaColocar === 'error' || !torneoParaColocar) {
      return NextResponse.json({ error: 'No se pudo leer el torneo. Intenta de nuevo.' }, { status: 500 })
    }
    const previo = await prechequearAltaConGrupo(admin, torneoParaColocar, body.groupId, body.confirmado === true)
    if (previo) return respuestaDeColocar(previo)
  }

  const course = tournament.courses

  let result
  if (body.mode === 'registered') {
    // Índice del jugador desde su perfil (server-side, no confiar en el cliente).
    const { data: profile, error: errPerfil } = await admin
      .from('profiles')
      .select('indice, genero')
      .eq('id', body.userId)
      .maybeSingle()
    // "No pude leer el perfil" no es "no tiene índice": sin esta guarda quedaba inscrito sin hándicap y sin género, y
    // nadie se enteraba (jugaba solo en gross). No se inscribe a ciegas: 500 reintentable, el panel muestra `message`.
    if (errPerfil) {
      void captureError(errPerfil, { context: 'api.organizador.players.perfil', meta: { slug: params.slug } })
      return NextResponse.json(
        { error: 'lookup_failed', message: 'No se pudo leer el índice del jugador. Intenta de nuevo.' },
        { status: 500 },
      )
    }
    const perfil = profile as { indice: number | null; genero: string | null } | null
    const indice = perfil?.indice ?? null

    // WHS: guardar ÍNDICE crudo. `resolveScoringCourseHcp(mode='whs')` recalcula
    // el course handicap usando el tee del jugador en scoring/leaderboard.
    // Legacy (raw): guardar COURSE HANDICAP pre-convertido porque
    // `resolveScoringCourseHcp(mode!='whs')` devuelve handicap_at_registration
    // directo sin recalcular.
    const isWhs = esModoHcpWhs(tournament.hcp_calc_mode)
    const handicapValue = indice != null
      ? isWhs
        ? indice
        : resolverCourseHandicap(indice, courseDataDeInscripcion(course))
      : null
    result = await enrollPlayer(admin, {
      tournamentId: tournament.id,
      torneo: tournament,
      identity: { kind: 'registered', userId: body.userId },
      handicapAtRegistration: handicapValue,
      // Congelado en players.genero (elige el tee de la fila VARONES/DAMAS).
      genero: perfil?.genero ?? null,
      categoryId: body.categoryId ?? null,
      // El gate de status es para AUTO-inscripción (self-service, sólo 'open').
      // El organizador gestiona el torneo y agrega jugadores en cualquier estado
      // (draft antes de abrir, o walk-ins una vez empezado) → sin gate. El cupo
      // sí se valida siempre. (Follow-up: definir si algún status debe bloquearlo.)
      enforceStatusGate: false,
    })
  } else {
    // Invitado: se guarda el ÍNDICE crudo tipeado por el organizador (el
    // leaderboard lo convierte a course handicap con el tee del jugador).
    result = await enrollPlayer(admin, {
      tournamentId: tournament.id,
      torneo: tournament,
      identity: { kind: 'guest', guestName: body.guestName },
      handicapAtRegistration: body.handicapIndex,
      // Un invitado no tiene perfil: queda null y el género sale de la
      // categoría (una categoría "Damas") si la tiene.
      genero: null,
      categoryId: body.categoryId ?? null,
      enforceStatusGate: false,
    })
  }

  if (!result.ok) {
    if (result.reason === 'unknown') {
      void captureError(new Error(result.message), {
        context: 'api.organizador.players.enroll',
        meta: { slug: params.slug, mode: body.mode },
      })
    }
    return NextResponse.json(
      { error: result.reason, message: result.message },
      { status: httpStatusFor(result.reason) }
    )
  }

  // Antes de colocarlo en su grupo: la fila de su tarjeta nace con el tee resuelto. Si la escritura falla, el jugador
  // YA está inscrito: se responde ok con `teeSinGuardar` (el panel avisa), nunca un error que invite a repetir el alta.
  let avisoDeTee: { teeSinGuardar?: true } = {}
  if (teeId !== null) {
    const { error: teeError } = await admin
      .from('players')
      .update({ tee_id: teeId })
      .eq('id', result.playerId)
      .eq('tournament_id', tournament.id)
    if (teeError) {
      void captureError(teeError, { context: 'api.organizador.players.tee', level: 'error', meta: { playerId: result.playerId, teeId } })
      avisoDeTee = { teeSinGuardar: true }
    }
  }

  if (!body.groupId || !torneoParaColocar || torneoParaColocar === 'error') {
    return NextResponse.json({ ok: true, playerId: result.playerId, ...avisoDeTee })
  }

  const colocado = await colocarInscrito(admin, torneoParaColocar, result.playerId, body.groupId, {
    desde: null,
    confirmado: body.confirmado === true,
  })
  if (colocado.ok) {
    const tabla = await alinearTeeYRefijarDelInscrito(admin, result.playerId)
    return NextResponse.json({ ok: true, playerId: result.playerId, colocado, ...avisoDeTablaDeSi(tabla), ...avisoDeTee })
  }
  // Inscrito, pero sin grupo: 207 con el motivo (la UI ofrece asignarlo a otro grupo).
  return NextResponse.json({ ok: true, playerId: result.playerId, colocado: false, ...cuerpoDeColocarFallido(colocado), ...avisoDeTee }, { status: 207 })
}
