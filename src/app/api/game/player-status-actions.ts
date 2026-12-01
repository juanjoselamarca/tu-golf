/**
 * Game actions — retiro (WD), descalificación (DQ) y deshacer el retiro de un jugador (índice en actions.ts).
 */

import { NextResponse } from 'next/server'
import type { Svc } from './game-errors'
import { captureError } from '@/lib/error-tracking'
import { INSCRITO_APROBADO_STATUS } from '@/golf/tournament-status'
import { anotaLasTarjetasDeLosInscritos } from '@/lib/data/tournaments/anotador-del-inscrito'

// ═══════════════════════════════════════════════════════════
// WITHDRAW / DISQUALIFY / REINSTATE PLAYER
// ═══════════════════════════════════════════════════════════

type CambioDeEstado = 'withdrawn' | 'disqualified' | 'reinstate'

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
 *   scorer de torneo, LB Open: `anotaLasTarjetasDeLosInscritos`).
 * - DQ (disqualified): solo organizador.
 * - Deshacer el WD (reinstate): los mismos que pueden retirar; solo vuelve a `approved` quien está en WD (nunca un DQ).
 */
async function setPlayerStatus(
  svc: Svc, userId: string, tournamentId: string,
  organizerId: string, tournamentStatus: string, body: Record<string, unknown>,
  cambio: CambioDeEstado,
): Promise<NextResponse> {
  const ids = idsDelCuerpo(body)
  if (!ids) return NextResponse.json({ error: 'player_id requerido' }, { status: 400 })
  const { reason } = body

  const { data: filas, error: lecturaError } = await svc
    .from('players')
    .select('id, user_id, status')
    .in('id', ids)
    .eq('tournament_id', tournamentId)
  if (lecturaError) return NextResponse.json({ error: 'No pudimos verificar el jugador. Intenta de nuevo.' }, { status: 503 })
  const jugadores = (filas ?? []) as Array<{ id: string; user_id: string | null; status: string | null }>
  if (jugadores.length !== ids.length) return NextResponse.json({ error: 'Jugador no encontrado en este torneo' }, { status: 404 })

  const isOrganizer = organizerId === userId
  // DQ solo lo puede aplicar el organizador
  if (cambio === 'disqualified' && !isOrganizer) {
    return NextResponse.json({ error: 'Solo el organizador puede descalificar jugadores' }, { status: 403 })
  }
  if (!isOrganizer && !(ids.length === 1 && jugadores[0].user_id === userId)) {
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

  if (tournamentStatus === 'closed') {
    return NextResponse.json({ error: 'No se puede modificar jugadores de un torneo cerrado' }, { status: 409 })
  }

  const cambios = cambio === 'reinstate'
    ? { status: INSCRITO_APROBADO_STATUS, status_reason: null, status_changed_at: new Date().toISOString() }
    : { status: cambio, status_reason: typeof reason === 'string' ? reason : null, status_changed_at: new Date().toISOString() }
  let update = svc.from('players').update(cambios).in('id', ids).eq('tournament_id', tournamentId)
  // Deshacer solo saca del WD: un DQ (o un inscrito que ya compite) no cambia por acá.
  if (cambio === 'reinstate') update = update.eq('status', 'withdrawn')
  const { error } = await update

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true, status: cambio === 'reinstate' ? INSCRITO_APROBADO_STATUS : cambio })
}

export async function withdrawPlayer(
  svc: Svc, userId: string, tournamentId: string,
  organizerId: string, tournamentStatus: string, body: Record<string, unknown>
): Promise<NextResponse> {
  return setPlayerStatus(svc, userId, tournamentId, organizerId, tournamentStatus, body, 'withdrawn')
}

export async function disqualifyPlayer(
  svc: Svc, userId: string, tournamentId: string,
  organizerId: string, tournamentStatus: string, body: Record<string, unknown>
): Promise<NextResponse> {
  return setPlayerStatus(svc, userId, tournamentId, organizerId, tournamentStatus, body, 'disqualified')
}

/** Deshacer «Se retiró» (WD → approved). Mismos permisos que retirar. */
export async function reinstatePlayer(
  svc: Svc, userId: string, tournamentId: string,
  organizerId: string, tournamentStatus: string, body: Record<string, unknown>
): Promise<NextResponse> {
  return setPlayerStatus(svc, userId, tournamentId, organizerId, tournamentStatus, body, 'reinstate')
}
