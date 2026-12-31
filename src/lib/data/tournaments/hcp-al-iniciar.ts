// src/lib/data/tournaments/hcp-al-iniciar.ts
//
// Hándicaps al iniciar un torneo: completar el índice del inscrito que hoy lo tiene, el contexto del hándicap de
// equipo de la ronda 1 y la relectura antes de ponerlo en juego. Salió de startTournament.ts (>600 LOC, «el que
// toca, ordena»); startTournament.ts lo re-exporta para no romper los imports existentes.

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import { hoyoDeSalidaEfectivo } from '@/golf/torneo/tarjeta-del-grupo'
import { resolveRoundPlayConfig, type TournamentRoundBase } from '@/golf/tournament-rounds'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { hcpPctDelTorneo, hcpPctDeRonda } from '@/golf/core/playing-handicap'
import { fetchCourseHolesOLanza, fetchLegacyHcpContext, type Client } from './leaderboard'
import type { StartGroup, StartPlayer, StartRoundConfig, StartTournamentInfo } from './startTournament'
import type { ContextoHcpDeEquipos } from './teamRounds'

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

export type { ContextoHcpDeEquipos }

/**
 * Contexto del handicap de equipo para la ronda 1, o null si el formato no
 * tiene handicap de equipo (best ball y formatos individuales). Lanza si la
 * base falla (`fetchLegacyHcpContext`, `fetchCourseHolesOLanza`): sin ratings el
 * handicap del equipo saldría del índice crudo, y sin hoyos, de un par de respaldo;
 * la ruta responde error y reintentar es seguro.
 */
export async function fetchContextoHcpDeEquipos(
  svc: SupabaseClient,
  tournament: StartTournamentInfo & { id: string },
  ronda1: StartRoundConfig,
): Promise<ContextoHcpDeEquipos | null> {
  const formato = resolveFormatoJuego(tournament)
  if (!isSharedBallFormat(formato)) return null
  // Efectivo y con los hoyos de la ronda 1: el inicio, la corrección y colocar leen el MISMO (`hoyo_inicio`, #932).
  const hoyoInicio = hoyoDeSalidaEfectivo(tournament.hoyo_inicio, ronda1.holeCount, formato)
  // El cast es sólo de tipos (mismo patrón que scoring.ts): los helpers del board
  // están tipados contra el cliente de servidor; la query es la misma.
  const client = svc as unknown as Client
  const [ctx, hoyos] = await Promise.all([
    fetchLegacyHcpContext(client, tournament.id),
    ronda1.courseId ? fetchCourseHolesOLanza(client, ronda1.courseId) : Promise.resolve([]),
  ])
  return {
    ctx,
    // Por el 10: el par de 10-18, no el de la ida.
    parTotal: parDeLaRondaDelTorneo(hoyos, ronda1.holeCount, ctx.course?.par_total, hoyoInicio),
    parDe18Hoyos: parDeLaRondaDelTorneo(hoyos, 18, ctx.course?.par_total),
    holeCount: ronda1.holeCount,
    hoyoInicio,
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

/** Copy cuando el comité cambió un grupo o la ronda (hoyos, formato, cancha, hoyo de salida) mientras el torneo se iniciaba. */
export const ERROR_COMITE_CAMBIO_AL_INICIAR =
  'El comité cambió el torneo o un grupo mientras se iniciaba. Intenta iniciar de nuevo.'

/** Copy cuando no se pudo releer la configuración de la ronda al iniciar. */
export const ERROR_RELEER_RONDA_AL_INICIAR = 'No se pudo verificar la configuración del torneo. Intenta de nuevo.'

/**
 * ¿Algún grupo tiene hoy otro hándicap del comité o anotador que el que se usó para armar su tarjeta? `usados`: los
 * grupos leídos al empezar el inicio; `finales`: la relectura antes de ponerlo en juego. Solo compara los grupos que
 * siguen: uno que ya no está no es un cambio del comité. OJO: un grupo borrado a mitad del inicio NO lo frena
 * `gruposSinTarjeta` (solo mira grupos existentes); ese hueco es anterior a esta función. Tampoco compara grupos ya
 * enlazados en un intento anterior contra su `ronda_equipos`: no hace falta, el panel solo escribe `handicap_comite` en
 * un grupo sin tarjeta (`guardarHandicapDelComite` filtra `ronda_libre_id IS NULL`). Puro: la relectura la hace la ruta (`fetchStartGroups`).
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
 * ¿La ronda armada (cancha, cantidad de hoyos, formato y hoyo de salida EFECTIVO) es hoy otra que la que se usó para
 * armar las tarjetas (el torneo `usado` y su `ronda1`, leídos al empezar)? Cualquiera de esas cosas cambia la tarjeta:
 * un 18 que pasó a 9 en stroke play sale por el 1 antes y después, pero sus tarjetas quedarían a 18; otra cancha trae
 * otro par y otro SI. Del hoyo de salida se compara el efectivo, no el número crudo: pasar el torneo de 9 a 18 o de scramble a stroke play deja un 10 guardado que ya
 * sale por el 1, y la tarjeta armada por el 10 quedaría mal. Al revés, un 10 crudo que no cambia el efectivo (un 18
 * hoyos) no frena el inicio. 'error' si la relectura falla: tampoco se inicia a ciegas.
 * También el hándicap de juego EFECTIVO (`hcpPctDelTorneo`: % y modalidad): se cambia hasta iniciar («Editar torneo»),
 * y la tarjeta armada con el % viejo puntuaría distinto de lo que el torneo dice.
 * true = cambió DURANTE este inicio (reintentar sirve).
 * Y el % de CADA tarjeta enlazada (`tarjetas`: los `ronda_libre_id` de la relectura, incluidas las que este inicio
 * saltó por ya armadas) contra el del torneo releído. Las de este inicio nacen con el % que rige (si cambió, ya salió
 * true arriba): una distinta es de un inicio anterior que falló a medias, de antes de que «Editar torneo» fijara todo
 * con tarjetas armadas. 'tarjeta-vieja': reintentar no la arregla (el inicio la salta); se reporta y va a soporte.
 */
export async function rondaDeSalidaCambioAlIniciar(
  svc: SupabaseClient,
  torneoId: string,
  usado: Pick<StartTournamentInfo, 'hoyo_inicio' | 'format' | 'formato_juego' | 'hcp_pct' | 'modo_juego'>,
  ronda1: Pick<StartRoundConfig, 'holeCount' | 'courseId'>,
  tarjetas: readonly string[] = [],
): Promise<boolean | 'error' | 'tarjeta-vieja'> {
  const { data, error } = await svc
    .from('tournaments')
    .select('hoyo_inicio, hole_count, format, formato_juego, hcp_pct, modo_juego, course_id, date_start')
    .eq('id', torneoId)
    .maybeSingle()
  if (error || !data) {
    void captureError(error ?? new Error('sin datos'), { context: 'start-tournament.releer-ronda', level: 'error' })
    return 'error'
  }
  const ahora = data as TournamentRoundBase & Pick<StartTournamentInfo, 'hoyo_inicio' | 'format' | 'formato_juego' | 'hcp_pct' | 'modo_juego'>
  // Mismos insumos que la tarjeta (`materializeGroupScorecard`): hoyos de la ronda 1 y el formato resuelto.
  const formatoAntes = resolveFormatoJuego(usado)
  const formatoAhora = resolveFormatoJuego(ahora)
  const ronda1Ahora = resolveRoundPlayConfig(ahora, [], 1)
  const hoyosRonda1Ahora = ronda1Ahora.holeCount
  if (hoyosRonda1Ahora !== ronda1.holeCount || formatoAhora !== formatoAntes) return true
  if ((ronda1Ahora.courseId ?? null) !== (ronda1.courseId ?? null)) return true
  if (hcpPctDelTorneo(ahora) !== hcpPctDelTorneo(usado)) return true
  if (hoyoDeSalidaEfectivo(ahora.hoyo_inicio, hoyosRonda1Ahora, formatoAhora)
    !== hoyoDeSalidaEfectivo(usado.hoyo_inicio, ronda1.holeCount, formatoAntes)) return true
  return tarjetasConOtroHcpPct(svc, torneoId, tarjetas, hcpPctDelTorneo(ahora))
}

/** Copy cuando una tarjeta de un inicio anterior quedó armada con otro hándicap de juego: reintentar no la arregla. */
export const ERROR_TARJETA_CON_OTRO_HCP_PCT =
  'No se pudo iniciar: una tarjeta quedó armada con otro hándicap de juego. No reintentes: escríbenos a soporte para dejarlo listo.'

/** ¿Alguna tarjeta tiene un % distinto del que rige? Mismo lector que el leaderboard (`hcpPctDeRonda`). */
async function tarjetasConOtroHcpPct(
  svc: SupabaseClient, torneoId: string, tarjetas: readonly string[], rige: number,
): Promise<false | 'error' | 'tarjeta-vieja'> {
  const ids = [...new Set(tarjetas)]
  if (ids.length === 0) return false
  const { data, error } = await svc.from('rondas_libres').select('id, hcp_pct').in('id', ids)
  if (error || !data || data.length !== ids.length) {
    void captureError(error ?? new Error('tarjetas incompletas'), { context: 'start-tournament.releer-hcp-pct-tarjetas', level: 'error' })
    return 'error'
  }
  const viejas = (data as Array<{ id: string; hcp_pct: number | null }>).filter((r) => hcpPctDeRonda(r) !== rige)
  if (viejas.length === 0) return false
  void captureError(new Error('tarjeta armada con otro hcp_pct'), {
    context: 'start-tournament.tarjeta-con-otro-hcp-pct', level: 'error',
    meta: { torneoId, rige, tarjetas: viejas.map((r) => ({ id: r.id, hcp_pct: r.hcp_pct })) },
  })
  return 'tarjeta-vieja'
}
