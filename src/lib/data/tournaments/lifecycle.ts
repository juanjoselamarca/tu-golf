// src/lib/data/tournaments/lifecycle.ts
//
// Cambios de estado del torneo: open (inscripciones), start (in_progress),
// close, cancel, revert-to-draft.

import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { avanzarLlaveTrasCerrarTarjetas } from './llave-reconciliar'
import { CRUCE_DEL_GRUPO_EMBED, decisionDelComiteTrabaReabrir, deshacerLaDecisionAlReabrir, siguienteEnJuegoAntesDeReabrir, type CruceDelGrupo } from './llave-decidir'
import { esBaseSinLlave } from './cruce-de-la-tarjeta'
import { start } from 'workflow/api'
import { captureError } from '@/lib/error-tracking'
import { pushRoundUpdate } from '@/lib/push/round-update'
import { pushTournamentFinal } from '@/lib/push/tournament-update'
import { CLOSED_ROUND_STATUSES_IN } from '@/golf/tournament-rounds'
import { RONDA_EN_CURSO, RONDA_FINALIZADA } from '@/golf/ronda-libre/estado-ronda'
import { guardarRondasDelCierre, historialDelCierre } from './historial-del-cierre'
import { recalculateIndices, recalculateIndicesWorkflow } from './recalculate-indices'

async function setStatus(
  supabase: SupabaseClient,
  tournamentId: string,
  status: string,
  extra: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await supabase
    .from('tournaments')
    .update({ ...extra, status })
    .eq('id', tournamentId)
  if (error) throw new Error(error.message)
}

/**
 * Abre las inscripciones (draft → open). Es la única vía para que un torneo
 * llegue a 'open', el único estado que `joinFlow` acepta para auto-inscripción.
 * No tiene efectos colaterales: sólo cambia el estado, no materializa rondas.
 */
export function openTournament(supabase: SupabaseClient, id: string): Promise<void> {
  return setStatus(supabase, id, 'open')
}

/**
 * Vuelve a borrador (open → draft) sin tocar jugadores ya inscritos. Permite al
 * organizador cerrar inscripciones temporalmente; las filas de `players` quedan
 * intactas (a diferencia de cancelTournament que borra todo).
 */
export function revertToDraft(supabase: SupabaseClient, id: string): Promise<void> {
  return setStatus(supabase, id, 'draft')
}

/**
 * Cierra el torneo y lo CONGELA: además de marcar el estado 'closed', finaliza
 * todas sus rondas para que no se puedan editar scores tras el cierre ("los
 * resultados serán definitivos"). Sin esto el board cambiaba después del cierre:
 *  - Path individual: el scoring mira `rounds.status` (`upsert_score` bloquea en
 *    closed/official) → cerramos las `rounds` del torneo.
 *  - Path de EQUIPOS: el scoring va por la RPC `upsert_ronda_equipos_scores`, que
 *    solo mira `rondas_libres.estado` → finalizamos las `rondas_libres`
 *    materializadas por grupo (linkadas vía `tournament_groups.ronda_libre_id`).
 *
 * Orden defensivo: se congela el scoring (rounds + rondas_libres) ANTES de marcar
 * el torneo 'closed'. Si algo falla, el torneo NO queda 'closed' con rondas
 * abiertas; el organizador reintenta (idempotente) y el board nunca cambia tras
 * un cierre "exitoso". Con el torneo cerrado, las rondas que cerró el cierre pasan
 * al historial en el workflow `historialDelCierre`; si no arranca, después de responder (`after`).
 *
 * `avisarSeguidores` (default true): push "Resultado final" a quienes siguen las rondas de equipo. El cierre
 * automático lo apaga: llega días después del juego y sería ruido.
 */
export async function closeTournament(
  supabase: SupabaseClient,
  id: string,
  { avisarSeguidores = true }: { avisarSeguidores?: boolean } = {},
): Promise<void> {
  // 1. Cerrar las rondas individuales del torneo.
  const { data: cerradas, error: rErr } = await supabase
    .from('rounds')
    .update({ status: 'closed' })
    .eq('tournament_id', id)
    // No re-tocar rondas ya finalizadas: 'closed' y 'official' (un resultado
    // oficializado no debe degradarse a 'closed'). Misma lista que el motor.
    .not('status', 'in', CLOSED_ROUND_STATUSES_IN)
    .select('id')
  if (rErr) throw new Error(rErr.message)

  // 2. Finalizar las rondas_libres materializadas por grupo (scoring de equipo).
  const { data: groups, error: gErr } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id')
    .eq('tournament_id', id)
    .not('ronda_libre_id', 'is', null)
  if (gErr) throw new Error(gErr.message)
  const rondaIds = (groups ?? [])
    .map((g) => (g as { ronda_libre_id: string | null }).ronda_libre_id)
    .filter((rid): rid is string => rid != null)
  let tarjetasCerradas: Array<{ rondaId: string; formato: string | null; estado: string }> = []
  if (rondaIds.length > 0) {
    const { data: finalizadas, error: rlErr } = await supabase
      .from('rondas_libres')
      .update({ estado: RONDA_FINALIZADA })
      .in('id', rondaIds)
      .select('id, codigo, formato_juego')
    if (rlErr) throw new Error(rlErr.message)
    tarjetasCerradas = ((finalizadas ?? []) as Array<{ id: string; formato_juego: string | null }>)
      .map((r) => ({ rondaId: r.id, formato: r.formato_juego, estado: RONDA_FINALIZADA }))
    // Cerrar el torneo es el "Resultado final" de sus rondas para quienes las siguen.
    // Best-effort: un push que falla NUNCA bloquea el cierre del torneo. Usa el
    // mismo service client que recibe closeTournament (api/game/actions.ts pasa svc).
    if (avisarSeguidores) try {
      await Promise.allSettled((finalizadas ?? []).map(r =>
        pushRoundUpdate(supabase, (r as { codigo: string }).codigo, undefined, undefined, { skipTournamentFanOut: true }).catch(err =>
          captureError(err, { context: 'push.round-update.close-tournament', meta: { codigo: (r as { codigo: string }).codigo } }))))
    } catch (err) {
      void captureError(err, { context: 'push.round-update.close-tournament', level: 'warning' })
    }
  }

  // 3. Marcar el torneo cerrado (último — ver orden defensivo arriba).
  await setStatus(supabase, id, 'closed')

  // 3b. Barrido tras cerrar: una tarjeta que el organizador reabrió entre el paso 2 y el 3 (`reabrirTarjetaDelGrupo`
  // leyó el torneo todavía en juego) vuelve a finalizada. Con la relectura de allá, ningún orden deja un torneo
  // cerrado con una tarjeta que acepta golpes: lo reabierto antes de este barrido lo cierra él; lo de después, ella.
  if (rondaIds.length > 0) {
    const { error: bErr } = await supabase
      .from('rondas_libres')
      .update({ estado: RONDA_FINALIZADA })
      .in('id', rondaIds)
      .eq('estado', RONDA_EN_CURSO)
    // El torneo ya quedó cerrado: un barrido que falla se reporta, pero no corta el historial del cierre.
    if (bErr) void captureError(new Error(bErr.message), { context: 'torneo.cierre.barrido-tarjetas', meta: { tournamentId: id } })
  }

  // 3c. The final result to whoever follows the tournament, a player or a team: always (`avisarSeguidores` only governs
  // the groups' followers). After the response: it never delays the close nor keeps the history from starting.
  after(() => pushTournamentFinal(supabase, id).catch((err: unknown) => {
    void captureError(err, { context: 'push.tournament-final', meta: { tournamentId: id } })
  }))

  // 3d. Llave de match play: los cruces cuyas tarjetas cerró el cierre y terminaron con ganador avanzan (el campeón
  // queda en la llave). Después de responder y en su propia transacción: nunca frena ni rompe el cierre. Sin tarjetas
  // de match play, ni una consulta (`avanzarLlaveTrasCerrarTarjetas`).
  if (tarjetasCerradas.length > 0) after(() => avanzarLlaveTrasCerrarTarjetas(supabase, tarjetasCerradas))

  // 4. Historial: después del cierre, para que nunca lo bloquee.
  const ids = ((cerradas ?? []) as Array<{ id: string }>).map(r => r.id)
  await start(historialDelCierre, [id, ids]).catch((e: unknown) => {
    void captureError(e, { context: 'torneo.historial-cierre', meta: { tournamentId: id } })
    after(() => guardarRondasDelCierre(id, ids))
  })
}

/**
 * Reabre un torneo cerrado (closed → in_progress). Inverso de closeTournament:
 * descongela rounds y rondas_libres para que los scores puedan editarse de nuevo.
 *
 * Orden: primero se marca in_progress, luego se descongelan las rondas. Si el
 * descongelo falla, el torneo queda in_progress con rondas cerradas — que es
 * preferible a que quede closed con rondas abiertas (inconsistencia peor).
 *
 * Limpia las marcas del cierre automático (`aviso_cierre_enviado_at`, `cerrado_automaticamente_at`): un torneo
 * reabierto ya no "se cerró solo", y si se vuelve a cerrar solo será con un aviso nuevo.
 */
export async function reopenTournament(supabase: SupabaseClient, id: string): Promise<void> {
  // 1. Reabrir el torneo primero
  await setStatus(supabase, id, 'in_progress', { aviso_cierre_enviado_at: null, cerrado_automaticamente_at: null })

  // 2. Reabrir las rondas individuales que estaban cerradas (no tocar 'official')
  const { error: rErr } = await supabase
    .from('rounds')
    .update({ status: 'in_progress' })
    .eq('tournament_id', id)
    .eq('status', 'closed')
  if (rErr) throw new Error(rErr.message)

  // 3. Reabrir las rondas_libres materializadas por grupo (scoring de equipo)
  const { data: groups, error: gErr } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id')
    .eq('tournament_id', id)
    .not('ronda_libre_id', 'is', null)
  if (gErr) throw new Error(gErr.message)
  const rondaIds = (groups ?? [])
    .map((g) => (g as { ronda_libre_id: string | null }).ronda_libre_id)
    .filter((rid): rid is string => rid != null)
  await reabrirRondasLibres(supabase, rondaIds)
}

/**
 * Reabre tarjetas de grupo finalizadas (`finalizada` → `en_curso`): vuelven a aceptar golpes y su resultado deja de
 * ser oficial hasta que se vuelvan a finalizar. Solo toca las finalizadas (una en curso queda igual: idempotente).
 * Devuelve los ids que reabrió. Fuente única para reabrir el torneo entero y para reabrir UNA tarjeta.
 */
async function reabrirRondasLibres(supabase: SupabaseClient, rondaIds: readonly string[]): Promise<string[]> {
  if (rondaIds.length === 0) return []
  const { data, error } = await supabase
    .from('rondas_libres')
    .update({ estado: RONDA_EN_CURSO })
    .in('id', rondaIds)
    .eq('estado', RONDA_FINALIZADA)
    .select('id')
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<{ id: string }>).map((r) => r.id)
}

/**
 * Qué pasó al reabrir la tarjeta de un grupo: `reabierta`; `ya_en_curso` (no estaba finalizada: un doble toque o un
 * reintento tras «Sin señal», no se escribió nada); `sin_tarjeta` (el grupo no es de ese torneo, o no tiene tarjeta);
 * `torneo_cerrado` (el torneo dejó de estar en juego mientras se reabría: la tarjeta volvió a quedar finalizada);
 * `siguiente_jugado` (llave de match play: el resultado de esta tarjeta ya llevó al ganador a un match que se empezó a
 * jugar; la tarjeta volvió a quedar finalizada y la corrección la decide el comité); `decidido_por_el_comite` (el
 * comité eligió quién pasa en ese cruce: la tarjeta no se reabre mientras esa decisión siga en pie).
 */
export type ResultadoReabrirTarjeta = 'reabierta' | 'ya_en_curso' | 'sin_tarjeta' | 'torneo_cerrado' | 'siguiente_jugado' | 'decidido_por_el_comite'

/** El grupo con su cruce de la llave en la misma consulta; base sin la llave (relación o tabla ausente) → sin cruce. */
async function leerGrupoParaReabrir(supabase: SupabaseClient, tournamentId: string, grupoId: string) {
  const leer = (columnas: string) => supabase
    .from('tournament_groups')
    .select(columnas)
    .eq('id', grupoId)
    .eq('tournament_id', tournamentId)
    .maybeSingle()
  const con = await leer(`ronda_libre_id, ${CRUCE_DEL_GRUPO_EMBED}`)
  const sinLlave = con.error && esBaseSinLlave(con.error, { grupoId })
  return sinLlave ? leer('ronda_libre_id') : con
}

type GrupoParaReabrir = { ronda_libre_id: string | null; tournament_bracket_matches?: CruceDelGrupo | CruceDelGrupo[] | null } | null
const cruceDelGrupo = (fila: GrupoParaReabrir): CruceDelGrupo | null => {
  const cruces = fila?.tournament_bracket_matches
  return (Array.isArray(cruces) ? cruces[0] : cruces) ?? null
}

/**
 * Reabre SOLO la tarjeta (ronda libre) de un grupo del torneo, para corregirla con el torneo en juego sin reabrir las
 * demás. El grupo se busca con su torneo: el de otro torneo es `sin_tarjeta`. Lanza si la base falla. El estado del
 * torneo lo decide quien llama (`reopenTarjetaAction`: solo en juego).
 */
export async function reabrirTarjetaDelGrupo(
  supabase: SupabaseClient,
  tournamentId: string,
  grupoId: string,
): Promise<ResultadoReabrirTarjeta> {
  const { data: grupo, error: gErr } = await leerGrupoParaReabrir(supabase, tournamentId, grupoId)
  if (gErr) throw new Error(gErr.message)
  const fila = grupo as unknown as GrupoParaReabrir
  const rondaId = fila?.ronda_libre_id ?? null
  if (!rondaId) return 'sin_tarjeta'
  // Llave: un cruce que decidió el comité, o cuyo resultado ya llevó a un match decidido o empezado, ni se reabre.
  if (decisionDelComiteTrabaReabrir(cruceDelGrupo(fila))) return 'decidido_por_el_comite'
  if (await siguienteEnJuegoAntesDeReabrir(supabase, cruceDelGrupo(fila))) return 'siguiente_jugado'
  const volverACerrar = async () => {
    const { error: vErr } = await supabase
      .from('rondas_libres')
      .update({ estado: RONDA_FINALIZADA })
      .eq('id', rondaId)
      .eq('estado', RONDA_EN_CURSO)
    if (vErr) throw new Error(vErr.message)
  }

  const reabiertas = await reabrirRondasLibres(supabase, [rondaId])
  if (reabiertas.length > 0) {
    // Carrera con el cierre (`closeTournament` finaliza las tarjetas y recién después marca el torneo, y el cierre
    // automático puede caer justo acá): un torneo cerrado no puede quedar con una tarjeta que acepta golpes. Se relee
    // el torneo DESPUÉS de escribir; si ya no está en juego, la tarjeta vuelve a finalizada.
    const { data: torneo, error: tErr } = await supabase
      .from('tournaments')
      .select('status')
      .eq('id', tournamentId)
      .maybeSingle()
    if (tErr) throw new Error(tErr.message)
    if ((torneo as { status: string } | null)?.status !== 'in_progress') {
      await volverACerrar()
      return 'torneo_cerrado'
    }
    // Llave de match play: el resultado que esta tarjeta decidió se deshace (si el siguiente no se jugó todavía). El
    // cruce se relee DESPUÉS de reabrir: lo leído antes pudo cambiar (una reconciliación que avanzó en el medio). Solo
    // si el grupo tiene cruce: un torneo sin llave no hace ni una consulta más.
    let decision: Awaited<ReturnType<typeof deshacerLaDecisionAlReabrir>> | 'del-comite'
    try {
      let cruce = cruceDelGrupo(fila)
      if (cruce) {
        const { data: releido, error: lErr } = await leerGrupoParaReabrir(supabase, tournamentId, grupoId)
        if (lErr) throw new Error(lErr.message)
        cruce = cruceDelGrupo(releido as unknown as GrupoParaReabrir)
      }
      // El comité decidió el cruce entre el pre-chequeo y la reapertura: la tarjeta vuelve a cerrar.
      decision = decisionDelComiteTrabaReabrir(cruce) ? 'del-comite' : await deshacerLaDecisionAlReabrir(supabase, cruce)
    } catch (e) {
      await volverACerrar()
      throw e
    }
    if (decision === 'del-comite') {
      await volverACerrar()
      return 'decidido_por_el_comite'
    }
    if (decision === 'siguiente-jugado') {
      await volverACerrar()
      return 'siguiente_jugado'
    }
    return 'reabierta'
  }

  // Nada que reabrir: ya estaba en curso, o la ronda ya no está.
  const { data: ronda, error: rErr } = await supabase
    .from('rondas_libres')
    .select('estado')
    .eq('id', rondaId)
    .maybeSingle()
  if (rErr) throw new Error(rErr.message)
  if (!ronda) return 'sin_tarjeta'
  return 'ya_en_curso'
}

export function cancelTournament(supabase: SupabaseClient, id: string): Promise<void> {
  return setStatus(supabase, id, 'cancelled')
}

/**
 * Deletes the tournament and everything that hangs from it in one transaction (`delete_tournament`). 'closed' if it
 * got closed meanwhile (the RPC re-checks under lock). The players who lost history cards get their Índice and level
 * recalculated in the `recalculateIndicesWorkflow` workflow; if it does not start, after the response (`after`).
 */
export async function deleteTournament(svc: SupabaseClient, id: string): Promise<'deleted' | 'closed'> {
  const { data, error } = await svc.rpc('delete_tournament', { p_tournament_id: id })
  if (error?.details === 'tournament_closed') return 'closed'
  if (error) throw new Error(error.message)
  const users = (data ?? []) as string[]
  if (users.length > 0) {
    await start(recalculateIndicesWorkflow, [id, users]).catch((e: unknown) => {
      void captureError(e, { context: 'torneo.indice-tras-borrado', meta: { tournamentId: id } })
      after(() => recalculateIndices(id, users))
    })
  }
  return 'deleted'
}
