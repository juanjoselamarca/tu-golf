/**
 * Game actions — ciclo de vida del torneo (inscripciones, cierre, reapertura, cancelación) (índice en actions.ts). Partido de actions.ts
 * sin cambio de conducta ("el que toca, ordena").
 */

import { NextResponse } from 'next/server'
import { openTournament, revertToDraft, closeTournament, reopenTournament, reabrirTarjetaDelGrupo } from '@/lib/data/tournaments/lifecycle'
import { isUuid } from '@/lib/uuid'
import { CODIGO_TARJETA_EN_CURSO, CODIGO_TARJETA_NO_ENCONTRADA } from '@/lib/api/codigos-game'
import { captureGameError, type Svc } from './game-errors'
import type { TournamentAccess } from '@/lib/data/tournaments/access'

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
  if (resultado === 'ya_en_curso') {
    return NextResponse.json({ error: 'La tarjeta ya está abierta.', code: CODIGO_TARJETA_EN_CURSO }, { status: 409 })
  }
  return NextResponse.json({ success: true })
}

export async function cancelTournament(
  svc: Svc, tournamentId: string,
  access: TournamentAccess, status: string
): Promise<NextResponse> {
  if (!access.can('tournament.delete')) {
    return NextResponse.json({ error: 'Solo el organizador puede cancelar el torneo' }, { status: 403 })
  }
  // Se puede eliminar un torneo mientras esté en borrador o con inscripciones
  // abiertas (ambos pre-inicio). Una vez 'in_progress'/'closed' no se borra.
  if (status !== 'draft' && status !== 'open') {
    return NextResponse.json({ error: 'Solo se puede eliminar un torneo antes de iniciarlo' }, { status: 409 })
  }

  const { data: rounds } = await svc.from('rounds').select('id').eq('tournament_id', tournamentId)
  if (rounds && rounds.length > 0) {
    const roundIds = rounds.map((r: { id: string }) => r.id)
    await svc.from('hole_scores').delete().in('round_id', roundIds)
    await svc.from('rounds').delete().eq('tournament_id', tournamentId)
  }

  const { data: grps } = await svc.from('tournament_groups').select('id').eq('tournament_id', tournamentId)
  if (grps && grps.length > 0) {
    const grpIds = grps.map((g: { id: string }) => g.id)
    await svc.from('tournament_group_players').delete().in('group_id', grpIds)
    await svc.from('tournament_groups').delete().eq('tournament_id', tournamentId)
  }

  await svc.from('players').delete().eq('tournament_id', tournamentId)
  await svc.from('categories').delete().eq('tournament_id', tournamentId)
  await svc.from('tournaments').delete().eq('id', tournamentId)

  return NextResponse.json({ success: true })
}
