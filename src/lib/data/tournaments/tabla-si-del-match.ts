/**
 * src/lib/data/tournaments/tabla-si-del-match.ts
 *
 * Escritura de la tabla de SI del match de una tarjeta de grupo de torneo (LB-22) y lectura del contexto de tees
 * con el que nace cada fila de la tarjeta (LB-24).
 *
 * `fijarTablaDeSiDelMatch` congela en `rondas_libres.si_course_id` la carta del jugador que RECIBE los golpes (el
 * de mayor course handicap) cuando es distinta de la de la ronda: una dama con «rojo · Damas» contra un varón. La
 * lectura (`fetchHoyosDeLaRondaLibre`) aplica esa tabla en el scorer, la vista en vivo, el GWI, el push y el cierre.
 * Idempotente: se llama al iniciar el torneo y tras cada cambio que puede mover quién recibe (índice, tee, grupo).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { COURSE_TEE_COLUMNS, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { canchaDeLaTablaDeSi } from '@/golf/ronda-libre/tabla-si-del-match'
import { modoDeJuego } from '@/golf/core/rules'
import { teeDeLaTarjetaDeTorneo, type ContextoTeesDelTorneo } from '@/golf/ronda-libre/tee-de-la-tarjeta-de-torneo'
import { getSiblingVariantTees, COURSE_VARIANT_COLUMNS } from '@/lib/data/course-tees'
import { courseHandicapsDeRonda } from '@/lib/data/ronda-libre'
import { cargarHoyosDelScorer } from '@/lib/data/ronda-libre-scorer'
import { indicesDePerfil } from '@/lib/data/indices-de-perfil'
import type { RondaLibre } from '@/types/ronda'

/** Lectura que no pudo hacerse: el caller decide (el inicio no pone el torneo en juego; el resto lo registra). */
export class LecturaDeTeesFallida extends Error {}

/**
 * Tees de la carta del torneo y de su variante de género, con la carta de cada uno. Un error LANZA: la fila de la
 * tarjeta no puede nacer con un tee adivinado.
 */
export async function contextoTeesDelTorneo(
  svc: Pick<SupabaseClient, 'from'>,
  courseId: string | null,
  teesDelTorneo: string | null,
): Promise<ContextoTeesDelTorneo> {
  if (!courseId) return { teesDelTorneo, courseTees: [], cartaPorTee: new Map() }
  const [{ data: course, error: cErr }, { data: propios, error: tErr }] = await Promise.all([
    svc.from('courses').select(COURSE_VARIANT_COLUMNS).eq('id', courseId).maybeSingle(),
    svc.from('course_tees').select(COURSE_TEE_COLUMNS).eq('course_id', courseId).order('nombre'),
  ])
  if (cErr || tErr) throw new LecturaDeTeesFallida(`tees del torneo: ${(cErr ?? tErr)?.message}`)
  const own = (propios ?? []) as unknown as CourseTeeRow[]
  const hermanos = course ? await getSiblingVariantTees(svc, course as never) : []
  const cartaPorTee = new Map<string, string>(own.map((t) => [t.id, courseId]))
  if (hermanos.length > 0) {
    const { data: cartas, error } = await svc.from('course_tees').select('id, course_id').in('id', hermanos.map((t) => t.id))
    if (error) throw new LecturaDeTeesFallida(`carta de los tees hermanos: ${error.message}`)
    for (const c of (cartas ?? []) as Array<{ id: string; course_id: string }>) cartaPorTee.set(c.id, c.course_id)
  }
  return { teesDelTorneo, courseTees: [...own, ...hermanos], cartaPorTee }
}

/** Inscrito tal como lo necesita la tabla de SI: su tee y su género. */
interface InscritoDeLaTarjeta {
  jugador_ronda_id: string | null
  players: {
    tee_id: string | null
    genero: string | null
    categories: { default_tee_color: string | null; gender?: string | null } | null
  } | null
}

export type ResultadoTablaDeSi = 'ok' | 'sin-columna' | 'no-aplica' | 'error'

const SIN_COLUMNA = new Set(['42703', '42501'])

/**
 * Fija (o limpia) la tabla de SI del match de la tarjeta `rondaId`. NUNCA lanza.
 * - 'no-aplica': la ronda no es la tarjeta de un grupo de torneo.
 * - 'sin-columna': la migración 20261202120000 no está aplicada (rige la carta de la ronda, como antes).
 * - 'error': no se pudo leer o escribir (queda en Sentry).
 */
export async function fijarTablaDeSiDelMatch(svc: SupabaseClient, rondaId: string): Promise<ResultadoTablaDeSi> {
  try {
    const { data: ronda, error: rErr } = await svc
      .from('rondas_libres')
      .select('id, course_id, tees, holes, hoyo_inicio, recorridos, hcp_pct, formato_juego, modo_juego, ronda_libre_jugadores(id, user_id, handicap, handicap_de_inscripcion, tees)')
      .eq('id', rondaId)
      .maybeSingle()
    if (rErr || !ronda) throw rErr ?? new Error('ronda no encontrada')
    const r = ronda as unknown as RondaLibre

    const { data: actual, error: aErr } = await svc.from('rondas_libres').select('si_course_id').eq('id', rondaId).maybeSingle()
    if (aErr) {
      if (SIN_COLUMNA.has((aErr as { code?: string }).code ?? '')) return 'sin-columna'
      throw aErr
    }
    const vigente = (actual as { si_course_id: string | null } | null)?.si_course_id ?? null

    const { data: grupo, error: gErr } = await svc
      .from('tournament_groups')
      .select('tournaments(tees), tournament_group_players(jugador_ronda_id, players(tee_id, genero, categories(default_tee_color, gender)))')
      .eq('ronda_libre_id', rondaId)
      .maybeSingle()
    if (gErr) throw gErr
    if (!grupo) return 'no-aplica'
    const g = grupo as unknown as { tournaments: { tees: string | null } | null; tournament_group_players: InscritoDeLaTarjeta[] }

    const objetivo = await cartaObjetivo(svc, r, g)
    if (objetivo !== vigente) {
      const { error: uErr } = await svc.from('rondas_libres').update({ si_course_id: objetivo }).eq('id', rondaId)
      if (uErr) throw uErr
    }
    return 'ok'
  } catch (err) {
    void captureError(err, { context: 'tabla-si-del-match.fijar', level: 'error', meta: { rondaId } })
    return 'error'
  }
}

/** La carta que manda en el match (null = la de la ronda), con el CH que PUNTÚA y el tee resuelto de cada uno. */
async function cartaObjetivo(
  svc: SupabaseClient,
  ronda: RondaLibre,
  grupo: { tournaments: { tees: string | null } | null; tournament_group_players: InscritoDeLaTarjeta[] },
): Promise<string | null> {
  const jugadores = ronda.ronda_libre_jugadores ?? []
  // Atajo: fuera de match play neto de 2 la tabla es siempre la de la ronda (sin leer nada más).
  if (ronda.formato_juego !== 'match_play' || modoDeJuego(ronda.modo_juego) !== 'neto' || jugadores.length !== 2) return null
  const ctx = await contextoTeesDelTorneo(svc, ronda.course_id, grupo.tournaments?.tees ?? ronda.tees ?? null)
  const { finalParTotal } = await cargarHoyosDelScorer(svc, ronda)
  // El MISMO handicap con que el motor reparte los golpes (también el de un sin índice, que juega con 0).
  const { courseHcpMap } = await courseHandicapsDeRonda(svc, ronda as never, finalParTotal, indicesDePerfil)
  const inscritoDe = new Map(grupo.tournament_group_players.map((p) => [p.jugador_ronda_id, p.players]))
  return canchaDeLaTablaDeSi({
    formato_juego: ronda.formato_juego,
    modo_juego: ronda.modo_juego,
    course_id: ronda.course_id,
    jugadores: jugadores.map((j) => {
      const inscrito = inscritoDe.get(j.id)
      return {
        courseHandicap: courseHcpMap[j.id],
        cartaDelTee: inscrito ? teeDeLaTarjetaDeTorneo(inscrito, ctx)?.carta ?? null : null,
      }
    }),
  })
}

/**
 * Re-fija la tabla de SI de la(s) tarjeta(s) de un inscrito tras un cambio que puede mover quién recibe golpes
 * (índice corregido, tee asignado, cambio de grupo). NUNCA lanza; un error queda en Sentry (lo de antes sigue
 * vigente y el próximo cambio o un reintento lo corrige).
 */
export async function refijarTablaDeSiDelInscrito(svc: SupabaseClient, playerId: string): Promise<void> {
  try {
    const { data, error } = await svc
      .from('tournament_group_players')
      .select('tournament_groups(ronda_libre_id)')
      .eq('player_id', playerId)
    if (error) throw error
    const rondas = new Set(
      ((data ?? []) as unknown as Array<{ tournament_groups: { ronda_libre_id: string | null } | null }>)
        .map((f) => f.tournament_groups?.ronda_libre_id)
        .filter((id): id is string => !!id),
    )
    for (const rondaId of rondas) await fijarTablaDeSiDelMatch(svc, rondaId)
  } catch (err) {
    void captureError(err, { context: 'tabla-si-del-match.refijar', level: 'error', meta: { playerId } })
  }
}
