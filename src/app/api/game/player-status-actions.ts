/**
 * Game actions — retiro (WD), descalificación (DQ) y deshacer el retiro de un jugador (índice en actions.ts).
 */

import { NextResponse } from 'next/server'
import type { Svc } from './game-errors'
import type { TournamentAccess } from '@/lib/data/tournaments/access'
import { captureError } from '@/lib/error-tracking'
import { INSCRITO_APROBADO_STATUS } from '@/golf/tournament-status'
import { FINALIZADO_STATUSES, torneoAceptaScores } from '@/golf/tournament-live-status'
import { anotaLasTarjetasDeLosInscritos } from '@/lib/data/tournaments/anotador-del-inscrito'
import { leerTopeDelEquipoAlVolver } from '@/lib/data/tournaments/tope-del-equipo-al-volver'
import { esFuncionInexistente } from '@/lib/data/funcion-inexistente'
import { mensajeDeMotivo } from '@/golf/torneo/gestion-en-juego'
import { esColumnaAusente } from '@/lib/data/pg-errors'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { reconciliarLaLlave, rpcDeLaLlave } from '@/lib/data/tournaments/llave-reconciliar'
import { AVISO_RETIRO_EN_LA_LLAVE, deshacerAdjudicacionesPorRetiro } from '@/lib/data/tournaments/llave-decidir'
import { leerCrucesDeLaLlave } from '@/lib/data/tournaments/llave'
import { efectoDelRetiroEnLaLlave, type EfectoDelRetiroEnLaLlave } from '@/golf/torneo/llave'

// ═══════════════════════════════════════════════════════════
// WITHDRAW / DISQUALIFY / REINSTATE PLAYER
// ═══════════════════════════════════════════════════════════

const ESTADO_CAMBIO_RECIEN = 'El estado de un jugador cambió recién. Recarga la tarjeta y revisa.'
const TORNEO_CERRADO = 'No se puede modificar jugadores de un torneo cerrado'
const CHOQUE_AL_GUARDAR = 'Hubo un choque al guardar. Intenta de nuevo.'

type CambioDeEstado = 'withdrawn' | 'disqualified' | 'reinstate'
type JugadorDelCambio = { id: string; user_id: string | null; status: string | null; tournaments?: { bracket_mode?: string | null } | null }

/**
 * Los jugadores a cambiar, con el modo de llave de su torneo en la MISMA consulta (sin consultas nuevas para los
 * torneos sin llave). Base sin `bracket_mode` (migración de la llave sin aplicar): se relee sin él = sin llave.
 */
async function leerJugadoresDelCambio(svc: Svc, ids: string[], tournamentId: string) {
  const leer = (columnas: string) => svc.from('players').select(columnas).in('id', ids).eq('tournament_id', tournamentId)
  const con = await leer('id, user_id, status, tournaments(bracket_mode)')
  return esColumnaAusente(con.error, 'bracket_mode') ? leer('id, user_id, status') : con
}

/** `player_ids` (la pareja que se retira en un solo UPDATE) o `player_id`. */
function idsDelCuerpo(body: Record<string, unknown>): string[] | null {
  const { player_id, player_ids } = body
  if (Array.isArray(player_ids)) {
    const ids = [...new Set(player_ids.filter((id): id is string => typeof id === 'string' && id.length > 0))]
    return ids.length > 0 && ids.length <= 4 && ids.length === player_ids.length ? ids : null
  }
  return typeof player_id === 'string' && player_id.length > 0 ? [player_id] : null
}

/**
 * Marca jugadores como retirados (WD) o descalificados (DQ), o deshace un WD.
 * NUNCA borra scores, rondas, ni el registro del jugador — el reglamento
 * USGA requiere preservar el historial. El leaderboard filtra por status.
 *
 * - WD (withdrawn): el jugador, el organizador o el ANOTADOR de su tarjeta (retiro a mitad de ronda desde el
 *   scorer de torneo, LB Open: `anotaLasTarjetasDeLosInscritos`). Quien no es el organizador solo retira a quien está
 *   compitiendo (`approved`): un DQ no se convierte en WD ni se re-escribe el WD que puso el organizador (409).
 * - DQ (disqualified): solo organizador.
 * - Deshacer el WD (reinstate): el organizador o el anotador de la tarjeta, NUNCA el propio jugador por ser él (si no,
 *   revertiría el WD del organizador o volvería sin pasar por el tope del equipo). Exige que todos estén en WD (409 si no).
 */
async function setPlayerStatus(
  svc: Svc, userId: string, tournamentId: string,
  access: TournamentAccess, tournamentStatus: string, body: Record<string, unknown>,
  cambio: CambioDeEstado,
): Promise<NextResponse> {
  const ids = idsDelCuerpo(body)
  if (!ids) return NextResponse.json({ error: 'player_id requerido' }, { status: 400 })
  const { reason } = body

  const { data: filas, error: lecturaError } = await leerJugadoresDelCambio(svc, ids, tournamentId)
  if (lecturaError) return NextResponse.json({ error: 'No pudimos verificar el jugador. Intenta de nuevo.' }, { status: 503 })
  const jugadores = (filas ?? []) as unknown as JugadorDelCambio[]
  if (jugadores.length !== ids.length) return NextResponse.json({ error: 'Jugador no encontrado en este torneo' }, { status: 404 })

  const isOrganizer = access.can('players.manage')
  // DQ solo lo puede aplicar el organizador
  if (cambio === 'disqualified' && !isOrganizer) {
    return NextResponse.json({ error: 'Solo el organizador puede descalificar jugadores' }, { status: 403 })
  }
  // El propio jugador solo se retira a sí mismo; deshacer nunca entra por ser él.
  const esElPropioJugador = cambio === 'withdrawn' && ids.length === 1 && jugadores[0].user_id === userId
  if (!isOrganizer && !esElPropioJugador) {
    let anota: boolean
    try {
      anota = await anotaLasTarjetasDeLosInscritos(svc, { tournamentId, playerIds: ids, userId })
    } catch (e) {
      // Falla de la base, no de permiso: un 403 cortaría el reintento del anotador.
      void captureError(e, { context: 'game-engine.retiro-anotador', level: 'error', meta: { tournamentId } })
      return NextResponse.json({ error: 'No pudimos verificar quién anota. Intenta de nuevo.' }, { status: 503 })
    }
    if (!anota) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  }

  // Torneo terminado (cerrado, publicado o finalizado): el resultado es definitivo; nadie cambia un estado.
  if (FINALIZADO_STATUSES.has(tournamentStatus)) {
    return NextResponse.json({ error: TORNEO_CERRADO }, { status: 409 })
  }
  if (cambio === 'reinstate' && !jugadores.every(j => j.status === 'withdrawn')) {
    return NextResponse.json({ error: 'Solo se puede deshacer el retiro de quien está retirado' }, { status: 409 })
  }
  if (cambio === 'withdrawn' && !isOrganizer && !jugadores.every(j => j.status === INSCRITO_APROBADO_STATUS)) {
    return NextResponse.json({ error: 'Este jugador ya no está compitiendo' }, { status: 409 })
  }

  if (cambio === 'reinstate') {
    const res = await deshacerRetiro(svc, tournamentId, ids)
    return res.ok && torneoAceptaScores(tournamentStatus) && juegaConLlave(jugadores[0]?.tournaments?.bracket_mode)
      ? deshacerConLlave(svc, tournamentId, ids)
      : res
  }

  const cambios = { status: cambio, status_reason: typeof reason === 'string' ? reason : null, status_changed_at: new Date().toISOString() }
  let update = svc.from('players').update(cambios).in('id', ids).eq('tournament_id', tournamentId)
  // Guard en la escritura, no solo en la lectura (Fable D2 v2): si el organizador cambia el estado entre ambas
  // (p. ej. un DQ), el UPDATE no lo pisa. El anotador solo retira a quien compite.
  const estadoEsperado = cambio === 'withdrawn' && !isOrganizer ? INSCRITO_APROBADO_STATUS : null
  if (estadoEsperado) update = update.eq('status', estadoEsperado)
  const { data: cambiadas, error } = await update.select('id')

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // Pareja a medias: si alguien cambió de estado en el intertanto, no se responde éxito por un cambio parcial.
  if (estadoEsperado && (cambiadas?.length ?? 0) < ids.length) {
    return NextResponse.json({ error: ESTADO_CAMBIO_RECIEN }, { status: 409 })
  }

  // Llave de match play: el retiro adjudica el match en la misma acción (`reconciliarLaLlave` → `adjudicar_por_retiro`:
  // walkover o retiro; quien espera rival, recién cuando lo tenga). El WD ya quedó: si la llave no se pudo poner al
  // día, queda en Sentry y la próxima pasada lo hace. Deshacer el WD deshace la adjudicación AUTOMÁTICA de ese retiro
  // (`deshacerConLlave`, más abajo); la del comité no.
  if (torneoAceptaScores(tournamentStatus) && juegaConLlave(jugadores[0]?.tournaments?.bracket_mode)) {
    await reconciliarLaLlave(svc, tournamentId)
    const llave = await efectoDelRetiro(svc, tournamentId, ids[0])
    return NextResponse.json({ success: true, status: cambio, ...(llave ? { llave } : {}) })
  }

  return NextResponse.json({ success: true, status: cambio })
}

/**
 * Qué hizo el retiro en la llave (`efectoDelRetiroEnLaLlave`), leído después de reconciliar: el toast del panel dice
 * que el match se adjudicó al rival, que el rival pasa cuando exista o que lo decide el comité. La llave es
 * individual: un solo jugador por cambio. Si la lectura falla, el WD ya quedó: sin `llave`, el toast de siempre.
 */
async function efectoDelRetiro(svc: Svc, tournamentId: string, jugador: string | undefined): Promise<EfectoDelRetiroEnLaLlave | null> {
  if (!jugador) return null
  try {
    return efectoDelRetiroEnLaLlave(await leerCrucesDeLaLlave(svc, tournamentId), jugador)
  } catch (e) {
    void captureError(e, { context: 'game-engine.retiro-efecto-en-la-llave', level: 'warning', meta: { tournamentId } })
    return null
  }
}

/**
 * Llave de match play, DESPUÉS de que `deshacer_retiro` respondió OK (el WD ya se deshizo): deshace la adjudicación
 * AUTOMÁTICA de ese retiro (un «Se retiró» por error; la del comité no se toca) y reconcilia. Si el match ya siguió en
 * la llave o su tarjeta tiene datos, `aviso` le dice a quien anota que lo resuelve el comité. Nunca falla: lo que no
 * se pudo poner al día queda en Sentry y la próxima pasada lo hace. Torneos sin llave no pasan por aquí.
 */
async function deshacerConLlave(svc: Svc, tournamentId: string, ids: string[]): Promise<NextResponse> {
  const { deshechas, alComite } = await deshacerAdjudicacionesPorRetiro(svc, tournamentId, ids)
  if (deshechas > 0) await reconciliarLaLlave(svc, tournamentId)
  return NextResponse.json({
    success: true, status: INSCRITO_APROBADO_STATUS, ...(alComite > 0 ? { aviso: AVISO_RETIRO_EN_LA_LLAVE } : {}),
  })
}

/** Hint de P0003 de `deshacer_retiro` → mensaje del 409. Uno desconocido (RPC más nueva) → «cambió recién». */
const MENSAJE_DESHACER: Record<string, string> = {
  torneo_cerrado: TORNEO_CERRADO,
  estado_cambio: ESTADO_CAMBIO_RECIEN,
  sin_tarjeta: 'Ya no tiene tarjeta en juego, así que no se puede reincorporar.',
  equipo_lleno: mensajeDeMotivo('equipo-lleno'),
}

/**
 * WD → approved por la RPC `deshacer_retiro` (20261221130000), antes y después del inicio: un solo camino. Con el
 * torneo en juego el trigger `aprobar_en_juego` corta el UPDATE directo de service_role (era un 500 y el anotador
 * reintentaba sin fin); la RPC queda exenta, y en juego exige que haya tenido tarjeta (cerrada o no: no la escribe; si
 * lo retiraron entre rondas, la RPC le crea la de la ronda en juego) y lugar en el equipo (el mismo predicado que colocar). El cupo del torneo no se mira: ya ocupaba su lugar. Todo o nada: si
 * algo no se cumple, no escribe y responde P0003 → 409 con el motivo.
 *
 * Orden de despliegue: el código llega a prod antes que la migración (`migraciones-prod` se aprueba después de
 * promover). Sin la RPC (`esFuncionInexistente`) se usa el UPDATE directo de antes: igual que hoy antes del inicio,
 * y en juego el trigger lo sigue cortando (el 500 que ya existía).
 */
async function deshacerRetiro(svc: Svc, tournamentId: string, ids: string[]): Promise<NextResponse> {
  let tope: number | null
  try {
    tope = await leerTopeDelEquipoAlVolver(svc, tournamentId, ids)
  } catch (e) {
    void captureError(e, { context: 'game-engine.deshacer-retiro-tope', level: 'error', meta: { tournamentId } })
    return NextResponse.json({ error: 'No pudimos verificar el equipo. Intenta de nuevo.' }, { status: 503 })
  }
  // Reintento ante deadlock (40P01): `deshacer_retiro` toma la tarjeta del grupo y después a los jugadores;
  // `adjudicar_por_retiro` (la llave) los toma al revés. Abortada, la transacción no dejó nada: reintentar es seguro.
  const { error } = await rpcDeLaLlave(() =>
    svc.rpc('deshacer_retiro', { p_tournament_id: tournamentId, p_player_ids: ids, p_tope_equipo: tope }))
  if (esFuncionInexistente(error)) {
    void captureError(error, { context: 'game-engine.deshacer-retiro-sin-rpc', level: 'warning', meta: { tournamentId } })
    return deshacerSinRpc(svc, tournamentId, ids)
  }
  if (error) {
    if (error.code === 'P0003') {
      return NextResponse.json({ error: MENSAJE_DESHACER[error.hint ?? ''] ?? ESTADO_CAMBIO_RECIEN }, { status: 409 })
    }
    void captureError(error, { context: 'game-engine.deshacer-retiro', level: 'error', meta: { tournamentId } })
    // Reintentos agotados por el choque de candados: transitorio (503, el anotador reintenta) y sin el texto crudo.
    if (error.code === '40P01') return NextResponse.json({ error: CHOQUE_AL_GUARDAR }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ success: true, status: INSCRITO_APROBADO_STATUS })
}

/** El camino de antes de la RPC (solo mientras la migración no esté aplicada): UPDATE con guard en la escritura. */
async function deshacerSinRpc(svc: Svc, tournamentId: string, ids: string[]): Promise<NextResponse> {
  const { data: cambiadas, error } = await svc.from('players')
    .update({ status: INSCRITO_APROBADO_STATUS, status_reason: null, status_changed_at: new Date().toISOString() })
    .in('id', ids).eq('tournament_id', tournamentId).eq('status', 'withdrawn')
    .select('id')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if ((cambiadas?.length ?? 0) < ids.length) return NextResponse.json({ error: ESTADO_CAMBIO_RECIEN }, { status: 409 })
  return NextResponse.json({ success: true, status: INSCRITO_APROBADO_STATUS })
}

export async function withdrawPlayer(
  svc: Svc, userId: string, tournamentId: string,
  access: TournamentAccess, tournamentStatus: string, body: Record<string, unknown>
): Promise<NextResponse> {
  return setPlayerStatus(svc, userId, tournamentId, access, tournamentStatus, body, 'withdrawn')
}

export async function disqualifyPlayer(
  svc: Svc, userId: string, tournamentId: string,
  access: TournamentAccess, tournamentStatus: string, body: Record<string, unknown>
): Promise<NextResponse> {
  return setPlayerStatus(svc, userId, tournamentId, access, tournamentStatus, body, 'disqualified')
}

/** Deshacer «Se retiró» (WD → approved). Mismos permisos que retirar. */
export async function reinstatePlayer(
  svc: Svc, userId: string, tournamentId: string,
  access: TournamentAccess, tournamentStatus: string, body: Record<string, unknown>
): Promise<NextResponse> {
  return setPlayerStatus(svc, userId, tournamentId, access, tournamentStatus, body, 'reinstate')
}
