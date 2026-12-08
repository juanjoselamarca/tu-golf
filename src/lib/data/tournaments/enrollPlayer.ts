/**
 * Inscripción canónica de un jugador a un torneo — FUENTE ÚNICA.
 *
 * Regla "un concepto, una fuente": antes había 3 caminos que insertaban en
 * `players` + `rounds` reimplementando la lógica por su cuenta, y el CUPO
 * (`max_players`) se validaba en UNO solo (self-service). Esta función es la
 * única puerta de escritura: valida el gate de status, valida el cupo y crea
 * el jugador + su ronda. Los 3 caminos (self-service, alta registrado del
 * organizador, alta invitado del organizador) la usan.
 *
 * Política de cupo (decisión PM 2026-07-09, "bloquear + ampliar"):
 *   - Toda alta que supere `max_players` se RECHAZA (server-side), venga del
 *     público o del organizador. No hay override silencioso por-jugador.
 *   - El organizador amplía el cupo editando `max_players` del torneo
 *     (ver src/lib/data/tournaments/cupo.ts) y recién ahí entran más.
 *
 * Corre siempre con el admin client (bypass RLS) detrás de un route handler
 * que ya autenticó al usuario. NUNCA llamar desde el cliente con la anon key.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { normalizeGender } from '@/golf/courses/gender-variant'
import { INSCRITO_APROBADO_STATUS, motivoNoInscribible, type MotivoNoInscribible } from '@/golf/tournament-status'
import type { TorneoConFechas } from '@/golf/tournament-live-status'
import { inscribeElComite } from '@/golf/torneo/dos-formatos'
import { esParteDeUnEvento } from '@/lib/data/torneos-dos-formatos'

/** Mensaje del rechazo por estado (lo ve el jugador que se inscribe). */
export const MENSAJE_NO_INSCRIBIBLE: Record<MotivoNoInscribible, string> = {
  borrador: 'Este torneo todavía no está disponible para inscripciones.',
  fecha_vencida: 'La fecha de este torneo ya pasó. Las inscripciones están cerradas.',
  cerrado: 'Este torneo ya no admite nuevas inscripciones.',
}

/** Rechazo del self-service en un torneo de evento (LB Open): ahí inscribe el comité, no el jugador. */
export const MENSAJE_INSCRIBE_EL_COMITE = 'En este torneo te inscribe el comité.'

/** Aviso genérico cuando la inscripción no se pudo completar por una falla (no por una regla del torneo). */
export const MENSAJE_INSCRIPCION_FALLIDA = 'No se pudo completar la inscripción. Intenta nuevamente.'

export type EnrollResult =
  | { ok: true; playerId: string }
  | {
      ok: false
      reason:
        | 'already_registered'
        | 'not_inscribible'
        | 'forbidden'
        | 'invalid_data'
        | 'tournament_full'
        | 'unknown'
      message: string
    }

export type EnrollIdentity =
  | { kind: 'registered'; userId: string }
  | { kind: 'guest'; guestName: string }

export interface EnrollArgs {
  tournamentId: string
  /** Status escrito + fechas: el gate es `motivoNoInscribible` (fuente única con la UI). */
  torneo: TorneoConFechas
  identity: EnrollIdentity
  /**
   * Valor a guardar en `players.handicap_at_registration`:
   *   - registrado → course handicap YA resuelto con `resolverCourseHandicap`
   *     (fuente única de course handicap 9h/18h — NO recalcular acá).
   *   - invitado   → índice crudo tipeado por el organizador (el leaderboard lo
   *     convierte a course handicap con el tee del jugador).
   */
  handicapAtRegistration: number | null
  /**
   * Género del jugador, CONGELADO en `players.genero` (como el handicap). Es
   * lo que elige el tee de la fila VARONES/DAMAS en board y scorer. Se
   * congela porque `profiles` no es legible por anon: leerlo en render haría
   * que el handicap dependa de quién mira. null = desconocido.
   */
  genero?: string | null
  categoryId?: string | null
  /**
   * true en self-service (sólo 'open' acepta inscripción); false en el alta del
   * organizador, que gestiona el torneo y puede agregar jugadores en 'draft'.
   * Default true (fail-safe).
   */
  enforceStatusGate?: boolean
  /** Reloj del gate (tests). Default: ahora. */
  ahora?: Date
}

export interface CapacityInfo {
  full: boolean
  /** Cupo configurado. null = sin tope. */
  maxPlayers: number | null
  /** Inscritos que ocupan cupo (status='approved'). */
  approved: number
}

/**
 * ¿El torneo llegó a su cupo? Cuenta SÓLO inscritos activos ('approved');
 * 'waitlist'/'withdrawn'/'disqualified' no ocupan cupo.
 *
 * OJO: esta función es sólo para DISPLAY y para el guard de `updateMaxPlayers`
 * (cupo.ts, no bajar el tope por debajo de los ya inscritos). El enforcement
 * REAL y ATÓMICO del cupo vive en el RPC `enroll_player`
 * (migrations/20260713_enroll_player_rpc.sql), que cuenta bajo `FOR UPDATE`.
 * Si cambia la regla de "qué status ocupa cupo", hay que tocar AMBOS lados.
 *
 * Lanza si la base no contesta: «no pude contar» no es «0 inscritos» (con 0, la guardia de
 * `updateMaxPlayers` dejaba el cupo bajo los ya inscritos).
 */
export async function tournamentCapacity(
  admin: SupabaseClient,
  tournamentId: string
): Promise<CapacityInfo> {
  const { data: tRow, error: errorTorneo } = await admin
    .from('tournaments')
    .select('max_players')
    .eq('id', tournamentId)
    .single()
  if (errorTorneo) throw errorTorneo
  const maxPlayers = (tRow as { max_players: number | null } | null)?.max_players ?? null
  // Contamos SIEMPRE los inscritos activos, aunque no haya tope: `updateMaxPlayers`
  // usa `approved` para impedir fijar el cupo por debajo de los ya inscritos, y ese
  // caso ocurre justamente cuando el torneo hoy no tiene tope (max_players null).
  const { count, error: errorCuenta } = await admin
    .from('players')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .eq('status', INSCRITO_APROBADO_STATUS)
  if (errorCuenta) throw errorCuenta
  const approved = count ?? 0
  const full = maxPlayers != null && maxPlayers > 0 && approved >= maxPlayers
  return { full, maxPlayers, approved }
}

/** Forma cruda del jsonb que devuelve el RPC `enroll_player`. */
type EnrollRpcResult = {
  ok: boolean
  player_id?: string
  reason?: 'tournament_full' | 'already_registered' | 'invalid_data'
  message?: string
}

/**
 * Inscribe un jugador (registrado o invitado) al torneo. Fuente única del
 * gate de status + cupo + INSERT players + INSERT rounds.
 *
 * El gate de estado vive acá (predicado `motivoNoInscribible`, compartido con la
 * UI). El cupo + los dos INSERT viven en el RPC `enroll_player`
 * (migrations/20260713_enroll_player_rpc.sql): una sola transacción con lock de
 * fila del torneo → cupo atómico y CERO orphan-rounds (si la ronda falla, el
 * jugador se revierte con ella).
 */
export async function enrollPlayer(admin: SupabaseClient, args: EnrollArgs): Promise<EnrollResult> {
  // (a) Gate de estado (self-service: 'open' y todavía por jugar). Fuente única con la
  // UI: `motivoNoInscribible` (src/golf/tournament-status.ts).
  const motivo = (args.enforceStatusGate ?? true) ? motivoNoInscribible(args.torneo, args.ahora ?? new Date()) : null
  if (motivo) {
    return { ok: false, reason: 'not_inscribible', message: MENSAJE_NO_INSCRIBIBLE[motivo] }
  }
  // (a') Torneo de un evento de dos formatos: inscribe el comité (`inscribeElComite`, la misma regla que la ficha y
  // /unirse). Sin poder leerlo (`null`) también se rechaza, pero con el aviso de reintentar (no se le dice «te inscribe
  // el comité» a quien quizá sí puede): inscribirse de más donde inscribe el comité es peor que pedir reintentar.
  // El alta del organizador (enforceStatusGate false) no pasa por acá.
  if (args.enforceStatusGate ?? true) {
    const enEvento = await esParteDeUnEvento(admin, args.tournamentId)
    if (enEvento === null) return { ok: false, reason: 'unknown', message: MENSAJE_INSCRIPCION_FALLIDA }
    if (inscribeElComite(enEvento)) return { ok: false, reason: 'not_inscribible', message: MENSAJE_INSCRIBE_EL_COMITE }
  }

  // (b) Cupo + INSERT players + INSERT rounds — ATÓMICO en el RPC.
  const { data, error } = await admin.rpc('enroll_player', {
    p_tournament_id: args.tournamentId,
    p_kind: args.identity.kind,
    p_user_id: args.identity.kind === 'registered' ? args.identity.userId : null,
    p_guest_name: args.identity.kind === 'guest' ? args.identity.guestName : null,
    p_handicap: args.handicapAtRegistration,
    p_category_id: args.categoryId ?? null,
    p_genero: normalizeGender(args.genero),
  })

  if (error) {
    void captureError(error, { context: 'enrollPlayer.rpc', level: 'error' })
    return {
      ok: false,
      reason: 'unknown',
      // El texto de Postgres va a captureError; el jugador lee el aviso de siempre (antes: «…: deadlock detected»).
      message: MENSAJE_INSCRIPCION_FALLIDA,
    }
  }

  const res = data as EnrollRpcResult | null
  if (res?.ok && res.player_id) {
    return { ok: true, playerId: res.player_id }
  }
  return {
    ok: false,
    reason: res?.reason ?? 'unknown',
    message: res?.message ?? MENSAJE_INSCRIPCION_FALLIDA,
  }
}
