// src/lib/data/tournaments/hcp-al-iniciar.ts
//
// Hándicaps al iniciar un torneo: completar el índice del inscrito que hoy lo tiene, el contexto del hándicap de
// equipo de la ronda 1 y la relectura antes de ponerlo en juego. Salió de startTournament.ts (>600 LOC, «el que
// toca, ordena»); startTournament.ts lo re-exporta para no romper los imports existentes.

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import { hoyoDeSalidaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import type { LegacyHcpContext } from '@/golf/leaderboard/types'
import { fetchCourseHoles, fetchLegacyHcpContext, type Client } from './leaderboard'
import type { StartGroup, StartPlayer, StartRoundConfig, StartTournamentInfo } from './startTournament'

/**
 * WHS: el aprobado inscrito sin índice (no lo tenía al inscribirse) y que HOY sí lo
 * tiene en su perfil queda con ese índice en `players.handicap_at_registration` (lo
 * que la inscripción habría guardado), para que tarjeta, equipo y leaderboard
 * puntúen con el mismo número. Sin esto la tarjeta y el equipo jugarían con 0.
 * Muta `players` en memoria con lo que quedó en la base. Devuelve false si una escritura
 * falla o si otro (el organizador desde otra pestaña) ya lo llenó entre la lectura y acá:
 * el reintento lee el valor nuevo, en vez de armar la tarjeta con uno que la base no tiene.
 */
export async function completarIndicesInscritos(
  svc: SupabaseClient,
  hcpCalcMode: string | null | undefined,
  players: StartPlayer[],
): Promise<boolean> {
  if (!esModoHcpWhs(hcpCalcMode)) return true
  for (const p of players) {
    const indice = p.profiles?.indice
    if (p.handicap_at_registration != null || indice == null) continue
    const { data, error } = await svc
      .from('players')
      .update({ handicap_at_registration: indice })
      .eq('id', p.id)
      .is('handicap_at_registration', null)
      .select('handicap_at_registration')
    if (error) {
      void captureError(error, { context: 'start-tournament.completar-indice', level: 'error', meta: { playerId: p.id } })
      return false
    }
    const guardado = (data as Array<{ handicap_at_registration: number | null }> | null)?.[0]?.handicap_at_registration
    if (guardado == null) return false
    p.handicap_at_registration = guardado
  }
  return true
}

/**
 * Lo que el handicap de equipo necesita de la ronda 1, leído UNA vez por inicio
 * (`fetchContextoHcpDeEquipos`): el contexto del gate WHS (modo, tees, ratings)
 * y el par de la ronda. Es el mismo que usa el board para el handicap
 * individual: el equipo y sus jugadores se miden contra la misma cancha.
 */
export interface ContextoHcpDeEquipos {
  ctx: LegacyHcpContext
  parTotal: number
  /** Par de una ronda de 18 en la misma cancha: mide el handicap completo. */
  parDe18Hoyos: number
}

/**
 * Contexto del handicap de equipo para la ronda 1, o null si el formato no
 * tiene handicap de equipo (best ball y formatos individuales). Lanza si la
 * base falla (`fetchLegacyHcpContext`): sin ratings el handicap del equipo
 * saldría del índice crudo; la ruta responde error y reintentar es seguro.
 */
export async function fetchContextoHcpDeEquipos(
  svc: SupabaseClient,
  tournament: StartTournamentInfo & { id: string },
  ronda1: StartRoundConfig,
): Promise<ContextoHcpDeEquipos | null> {
  if (!isSharedBallFormat(resolveFormatoJuego(tournament))) return null
  // El cast es sólo de tipos (mismo patrón que tvBoard): los helpers del board
  // están tipados contra el cliente de servidor; la query es la misma.
  const client = svc as unknown as Client
  const [ctx, hoyos] = await Promise.all([
    fetchLegacyHcpContext(client, tournament.id),
    ronda1.courseId ? fetchCourseHoles(client, ronda1.courseId) : Promise.resolve([]),
  ])
  return {
    ctx,
    // Por el 10: el par de 10-18, no el de la ida (`hoyo_inicio`, #932).
    parTotal: parDeLaRondaDelTorneo(hoyos, ronda1.holeCount, ctx.course?.par_total, hoyoDeSalidaDelTorneo(tournament.hoyo_inicio)),
    parDe18Hoyos: parDeLaRondaDelTorneo(hoyos, 18, ctx.course?.par_total),
  }
}

/** Copy cuando el organizador corrigió un hándicap mientras el torneo se iniciaba. */
export const ERROR_HANDICAP_CAMBIO_AL_INICIAR =
  'Un hándicap cambió mientras se iniciaba el torneo. Intenta iniciar de nuevo.'

/**
 * Antes de poner el torneo en juego: ¿algún aprobado tiene hoy otro `handicap_at_registration`
 * que el que se usó para armar tarjetas y equipos? Si la corrección del hándicap
 * (`editarHandicapInscrito`) escribió entre la lectura del inicio y acá, sin tarjeta enlazada
 * todavía, la tarjeta y el equipo quedaron con el número viejo: el inicio falla y se reintenta.
 * 'error' si la relectura falla (tampoco se inicia a ciegas).
 */
export async function handicapsCambiaronAlIniciar(
  svc: SupabaseClient,
  aprobados: StartPlayer[],
): Promise<boolean | 'error'> {
  if (aprobados.length === 0) return false
  const { data, error } = await svc
    .from('players')
    .select('id, handicap_at_registration')
    .in('id', aprobados.map((p) => p.id))
  if (error || !data) {
    void captureError(error ?? new Error('sin datos'), { context: 'start-tournament.releer-handicaps', level: 'error' })
    return 'error'
  }
  const ahora = new Map(
    (data as Array<{ id: string; handicap_at_registration: number | string | null }>).map((p) => [
      p.id,
      p.handicap_at_registration == null ? null : Number(p.handicap_at_registration),
    ]),
  )
  return aprobados.some((p) => {
    const antes = p.handicap_at_registration == null ? null : Number(p.handicap_at_registration)
    return !ahora.has(p.id) || ahora.get(p.id) !== antes
  })
}

/** Copy cuando el comité cambió hándicap, anotador o hoyo de salida mientras el torneo se iniciaba. */
export const ERROR_COMITE_CAMBIO_AL_INICIAR =
  'El comité cambió un grupo (hándicap, anotador u hoyo de salida) mientras se iniciaba el torneo. Intenta iniciar de nuevo.'

/**
 * ¿Algún grupo tiene hoy otro hándicap del comité o anotador que el que se usó para armar su tarjeta? `usados`: los
 * grupos leídos al empezar el inicio; `finales`: la relectura antes de ponerlo en juego. Solo compara los grupos que
 * siguen: uno que ya no está no es un cambio del comité. OJO: un grupo borrado a mitad del inicio NO lo frena
 * `gruposSinTarjeta` (solo mira grupos existentes); ese hueco es anterior a esta función. Tampoco compara grupos ya
 * enlazados en un intento anterior contra su `ronda_equipos`: hoy nadie escribe `handicap_comite` tras armar la
 * tarjeta; el PR del panel que lo haga debe cubrirlo. Puro: la relectura la hace la ruta (`fetchStartGroups`).
 */
export function gruposDelComiteCambiaron(
  usados: ReadonlyArray<Pick<StartGroup, 'id' | 'handicap_comite' | 'anotador_user_id'>>,
  finales: ReadonlyArray<Pick<StartGroup, 'id' | 'handicap_comite' | 'anotador_user_id'>>,
): boolean {
  const ahora = new Map(finales.map((g) => [g.id, g]))
  return usados.some((g) => {
    const f = ahora.get(g.id)
    if (!f) return false
    return (f.handicap_comite ?? null) !== (g.handicap_comite ?? null)
      || (f.anotador_user_id ?? null) !== (g.anotador_user_id ?? null)
  })
}

/**
 * ¿El hoyo de salida del torneo es hoy otro que el que se usó (`usado`, leído al empezar)? 'error' si la relectura
 * falla: tampoco se inicia a ciegas.
 */
export async function hoyoDeSalidaCambioAlIniciar(
  svc: SupabaseClient,
  torneoId: string,
  usado: number | null | undefined,
): Promise<boolean | 'error'> {
  const { data, error } = await svc.from('tournaments').select('hoyo_inicio').eq('id', torneoId).maybeSingle()
  if (error || !data) {
    void captureError(error ?? new Error('sin datos'), { context: 'start-tournament.releer-hoyo-inicio', level: 'error' })
    return 'error'
  }
  return ((data as { hoyo_inicio: number | null }).hoyo_inicio ?? 1) !== (usado ?? 1)
}
