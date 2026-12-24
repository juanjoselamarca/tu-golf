/**
 * Game actions — ciclo de vida del torneo (inscripciones, cierre, reapertura, cancelación) (índice en actions.ts). Partido de actions.ts
 * sin cambio de conducta ("el que toca, ordena").
 */

import { NextResponse } from 'next/server'
import { openTournament, revertToDraft, closeTournament, reopenTournament, reabrirTarjetaDelGrupo, deleteTournament } from '@/lib/data/tournaments/lifecycle'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { isUuid } from '@/lib/uuid'
import { CODIGO_TARJETA_EN_CURSO, CODIGO_TARJETA_NO_ENCONTRADA } from '@/lib/api/codigos-game'
import { captureGameError, type Svc } from './game-errors'
import type { TournamentAccess } from '@/lib/data/tournaments/access'
import { MENSAJE_REABRIR_CON_DECISION_DEL_COMITE } from '@/lib/data/tournaments/llave-decidir'

// ═══════════════════════════════════════════════════════════
// ABRIR INSCRIPCIONES (draft → open) / VOLVER A BORRADOR (open → draft)
// ═══════════════════════════════════════════════════════════

/**
 * Abre las inscripciones de un torneo: draft → open. Es la única vía para que
 * un torneo alcance 'open', el estado que habilita la auto-inscripción en
 * `/torneo/[slug]/unirse`. Sólo el organizador, sólo desde 'draft'.
 * La validación de organizador del route ya corrió (no está en selfAuthActions),
 * pero re-chequeamos acá por defensa en profundidad.
 */
export async function openInscriptions(
  svc: Svc, tournamentId: string,
  access: TournamentAccess, status: string
): Promise<NextResponse> {
  if (!access.can('play.run')) {
    return NextResponse.json({ error: 'Solo el organizador puede abrir las inscripciones' }, { status: 403 })
  }
  if (status !== 'draft') {
    return NextResponse.json({ error: 'Solo se pueden abrir inscripciones desde un torneo en borrador' }, { status: 409 })
  }
  try {
    await openTournament(svc, tournamentId)
  } catch (e) {
    captureGameError('open_inscriptions', e, { tournamentId })
    return NextResponse.json({ error: 'No se pudieron abrir las inscripciones' }, { status: 500 })
  }
  return NextResponse.json({ success: true, status: 'open' })
}

/**
 * Vuelve un torneo a borrador: open → draft. Conserva los jugadores ya
 * inscritos (no borra `players`). Sirve para pausar inscripciones sin destruir.
 */
export async function revertInscriptions(
  svc: Svc, tournamentId: string,
  access: TournamentAccess, status: string
): Promise<NextResponse> {
  if (!access.can('play.run')) {
    return NextResponse.json({ error: 'Solo el organizador puede cerrar las inscripciones' }, { status: 403 })
  }
  if (status !== 'open') {
    return NextResponse.json({ error: 'Solo se puede volver a borrador un torneo con inscripciones abiertas' }, { status: 409 })
  }
  try {
    await revertToDraft(svc, tournamentId)
  } catch (e) {
    captureGameError('revert_to_draft', e, { tournamentId })
    return NextResponse.json({ error: 'No se pudo volver a borrador' }, { status: 500 })
  }
  return NextResponse.json({ success: true, status: 'draft' })
}

/**
 * Cierra el torneo (in_progress → closed) y CONGELA sus rondas para que no se
 * puedan editar scores tras el cierre. Server-side + service client: valida
 * organizador acá (defensa en profundidad; el route ya lo exige) y evita depender
 * del RLS del cliente para las escrituras de freeze (a diferencia del update
 * directo que hacía el hook antes). Ver `closeTournament` en data/lifecycle.
 */
export async function closeTournamentAction(
  svc: Svc, tournamentId: string,
  access: TournamentAccess, status: string
): Promise<NextResponse> {
  if (!access.can('play.run')) {
    return NextResponse.json({ error: 'Solo el organizador puede cerrar el torneo' }, { status: 403 })
  }
  if (status !== 'in_progress') {
    return NextResponse.json({ error: 'Solo se puede cerrar un torneo en curso' }, { status: 409 })
  }
  try {
    await closeTournament(svc, tournamentId)
  } catch (e) {
    captureGameError('close_tournament', e, { tournamentId })
    return NextResponse.json({ error: 'No se pudo cerrar el torneo' }, { status: 500 })
  }
  return NextResponse.json({ success: true, status: 'closed' })
}

/**
 * Reabre un torneo cerrado (closed → in_progress). Descongela rondas y
 * rondas_libres para que los scores puedan volver a editarse.
 */
export async function reopenTournamentAction(
  svc: Svc, tournamentId: string,
  access: TournamentAccess, status: string
): Promise<NextResponse> {
  if (!access.can('play.run')) {
    return NextResponse.json({ error: 'Solo el organizador puede reabrir el torneo' }, { status: 403 })
  }
  if (status !== 'closed') {
    return NextResponse.json({ error: 'Solo se puede reabrir un torneo cerrado' }, { status: 409 })
  }
  try {
    await reopenTournament(svc, tournamentId)
  } catch (e) {
    captureGameError('reopen_tournament', e, { tournamentId })
    return NextResponse.json({ error: 'No se pudo reabrir el torneo' }, { status: 500 })
  }
  return NextResponse.json({ success: true, status: 'in_progress' })
}

/** Reabrir una tarjeta con el torneo cerrado (al pedirlo, o porque se cerró mientras se reabría): mismo aviso. */
const TORNEO_CERRADO_REABRE_PRIMERO = 'El torneo está cerrado. Reabre el torneo primero.'

/**
 * Reabre UNA tarjeta finalizada (la de un grupo) con el torneo en juego, para corregir un hoyo sin reabrir las demás.
 * Solo el organizador (403) y solo con el torneo en juego (409; cerrado: primero se reabre el torneo). 404 si el grupo
 * no es del torneo o no tiene tarjeta; 409 `tarjeta_en_curso` si no estaba finalizada (el panel lo toma como hecho:
 * un doble toque o un reintento no es un error para el organizador).
 */
export async function reopenTarjetaAction(
  svc: Svc, tournamentId: string,
  access: TournamentAccess, status: string, body: { grupo_id?: unknown },
): Promise<NextResponse> {
  if (!access.can('play.run')) {
    return NextResponse.json({ error: 'Solo el organizador puede reabrir una tarjeta' }, { status: 403 })
  }
  if (status !== 'in_progress') {
    return NextResponse.json({
      error: status === 'closed'
        ? TORNEO_CERRADO_REABRE_PRIMERO
        : 'Solo se puede reabrir una tarjeta con el torneo en juego.',
    }, { status: 409 })
  }
  const grupoId = body.grupo_id
  if (!isUuid(grupoId)) {
    return NextResponse.json({ error: 'grupo_id inválido' }, { status: 400 })
  }
  let resultado: Awaited<ReturnType<typeof reabrirTarjetaDelGrupo>>
  try {
    resultado = await reabrirTarjetaDelGrupo(svc, tournamentId, grupoId)
  } catch (e) {
    captureGameError('reopen_tarjeta', e, { tournamentId, grupoId })
    return NextResponse.json({ error: 'No se pudo reabrir la tarjeta. Intenta de nuevo.' }, { status: 500 })
  }
  if (resultado === 'torneo_cerrado') {
    return NextResponse.json({ error: TORNEO_CERRADO_REABRE_PRIMERO }, { status: 409 })
  }
  if (resultado === 'sin_tarjeta') {
    return NextResponse.json({ error: 'Esa tarjeta no es de este torneo.', code: CODIGO_TARJETA_NO_ENCONTRADA }, { status: 404 })
  }
  if (resultado === 'siguiente_jugado') {
    return NextResponse.json({ error: 'El match siguiente ya empezó: esta tarjeta ya no se puede reabrir.' }, { status: 409 })
  }
  if (resultado === 'decidido_por_el_comite') {
    return NextResponse.json({ error: MENSAJE_REABRIR_CON_DECISION_DEL_COMITE }, { status: 409 })
  }
  if (resultado === 'ya_en_curso') {
    return NextResponse.json({ error: 'La tarjeta ya está abierta.', code: CODIGO_TARJETA_EN_CURSO }, { status: 409 })
  }
  return NextResponse.json({ success: true })
}

const CLOSED_TOURNAMENT_CANNOT_BE_DELETED = 'Un torneo cerrado no se puede eliminar.'

export async function cancelTournament(
  svc: Svc, tournamentId: string,
  access: TournamentAccess, status: string
): Promise<NextResponse> {
  if (!access.can('tournament.delete')) {
    return NextResponse.json({ error: 'Solo el organizador puede eliminar el torneo' }, { status: 403 })
  }
  // A closed tournament is not deleted: closing is what makes its results final.
  if (!torneoSinEmpezar(status) && status !== 'in_progress') {
    return NextResponse.json({ error: CLOSED_TOURNAMENT_CANNOT_BE_DELETED }, { status: 409 })
  }
  try {
    if ((await deleteTournament(svc, tournamentId)) === 'closed') {
      return NextResponse.json({ error: CLOSED_TOURNAMENT_CANNOT_BE_DELETED }, { status: 409 })
    }
  } catch (e) {
    captureGameError('cancel_tournament', e, { tournamentId })
    return NextResponse.json({ error: 'No se pudo eliminar el torneo' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
