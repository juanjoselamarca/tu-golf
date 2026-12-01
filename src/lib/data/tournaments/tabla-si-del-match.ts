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
import { esSinColumnaDeTablaDeSi } from '@/lib/data/course-holes'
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

/**
 * Fija (o limpia) la tabla de SI del match de la tarjeta `rondaId`. NUNCA lanza.
 * - 'no-aplica': la ronda no es la tarjeta de un grupo de torneo.
 * - 'sin-columna': la migración 20261202120000 no está aplicada (rige la carta de la ronda, como antes).
 * - 'error': no se pudo leer o escribir (queda en Sentry).
 */
export async function fijarTablaDeSiDelMatch(
  svc: SupabaseClient,
  rondaId: string,
  /** Tees del torneo ya leídos (el inicio los lee una vez para todos los grupos); sin ellos se leen acá. */
  teesDelTorneo?: ContextoTeesDelTorneo,
): Promise<ResultadoTablaDeSi> {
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
      if (esSinColumnaDeTablaDeSi(aErr)) return 'sin-columna'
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

    const objetivo = await cartaObjetivo(svc, r, g, teesDelTorneo)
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

/** Matches que se fijan a la vez al iniciar: acota las conexiones contra PostgREST en un torneo grande. */
const FIJAR_EN_PARALELO = 4

/**
 * Inicio del torneo: fija la tabla de SI de todas las tarjetas, con los tees ya leídos y de a
 * `FIJAR_EN_PARALELO` (Fable #950 P2-c). `false` si alguna dio 'error' (el inicio se deshace y se reintenta).
 */
export async function fijarTablasDeSiDeLosMatches(
  svc: SupabaseClient,
  rondaIds: readonly string[],
  teesDelTorneo: ContextoTeesDelTorneo,
): Promise<boolean> {
  const cola = [...rondaIds]
  let todoOk = true
  const trabajador = async () => {
    for (let id = cola.shift(); id !== undefined; id = cola.shift()) {
      if ((await fijarTablaDeSiDelMatch(svc, id, teesDelTorneo)) === 'error') todoOk = false
    }
  }
  await Promise.all(Array.from({ length: Math.min(FIJAR_EN_PARALELO, cola.length) }, trabajador))
  return todoOk
}

/** La carta que manda en el match (null = la de la ronda), con el CH que PUNTÚA y el tee resuelto de cada uno. */
async function cartaObjetivo(
  svc: SupabaseClient,
  ronda: RondaLibre,
  grupo: { tournaments: { tees: string | null } | null; tournament_group_players: InscritoDeLaTarjeta[] },
  leidos?: ContextoTeesDelTorneo,
): Promise<string | null> {
  const jugadores = ronda.ronda_libre_jugadores ?? []
  // Atajo: fuera de match play neto de 2 la tabla es siempre la de la ronda (sin leer nada más).
  if (ronda.formato_juego !== 'match_play' || modoDeJuego(ronda.modo_juego) !== 'neto' || jugadores.length !== 2) return null
  const ctx = leidos ?? await contextoTeesDelTorneo(svc, ronda.course_id, grupo.tournaments?.tees ?? ronda.tees ?? null)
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

/** Resultado de re-fijar tras un cambio del inscrito; 'pendiente' = no se pudo (queda en Sentry): la API lo avisa. */
export type ResultadoRefijar = 'ok' | 'pendiente'

/** Lo que la API agrega a su respuesta OK: `tablaDeSi: 'pendiente'` solo si el re-fijado falló (fuente única). */
export function avisoDeTablaDeSi(r: ResultadoRefijar): { tablaDeSi?: 'pendiente' } {
  return r === 'pendiente' ? { tablaDeSi: 'pendiente' } : {}
}

/** Tarjetas de grupo (rondas_libres) donde está el inscrito. Lanza si la lectura falla. */
async function tarjetasDelInscrito(svc: SupabaseClient, playerId: string) {
  const { data, error } = await svc
    .from('tournament_group_players')
    .select('jugador_ronda_id, players(tee_id, genero, categories(default_tee_color, gender)), tournament_groups(ronda_libre_id, tournaments(tees))')
    .eq('player_id', playerId)
  if (error) throw error
  return ((data ?? []) as unknown as Array<InscritoDeLaTarjeta & {
    tournament_groups: { ronda_libre_id: string | null; tournaments: { tees: string | null } | null } | null
  }>).filter((f) => !!f.tournament_groups?.ronda_libre_id)
}

/**
 * Re-fija la tabla de SI de la(s) tarjeta(s) de un inscrito tras un cambio que puede mover quién recibe golpes
 * (índice corregido, tee asignado, cambio de grupo). NUNCA lanza: 'pendiente' si algo falló (queda en Sentry; lo
 * de antes sigue vigente y la API lo informa para que el organizador reintente, Fable #950 P2-a).
 */
export async function refijarTablaDeSiDelInscrito(svc: SupabaseClient, playerId: string): Promise<ResultadoRefijar> {
  try {
    const rondas = new Set((await tarjetasDelInscrito(svc, playerId)).map((f) => f.tournament_groups!.ronda_libre_id as string))
    let pendiente = false
    for (const rondaId of rondas) if ((await fijarTablaDeSiDelMatch(svc, rondaId)) === 'error') pendiente = true
    return pendiente ? 'pendiente' : 'ok'
  } catch (err) {
    void captureError(err, { context: 'tabla-si-del-match.refijar', level: 'error', meta: { playerId } })
    return 'pendiente'
  }
}

/**
 * Cambio de tee en juego (LB-24, Fable #950 P1-2): la fila de la tarjeta del inscrito (`ronda_libre_jugadores.tees`)
 * pasa al tee resuelto AHORA (`teeDeLaTarjetaDeTorneo`: el asignado, o el de su categoría / el del torneo si se
 * limpió), así el scorer reparte con el tee nuevo y la tabla de SI se re-fija sobre él. Después re-fija.
 * Un tee que no se resuelve no pisa el que la fila tenía. NUNCA lanza; 'pendiente' si algo falló.
 */
export async function alinearTeeYRefijarDelInscrito(svc: SupabaseClient, playerId: string): Promise<ResultadoRefijar> {
  try {
    const filas = await tarjetasDelInscrito(svc, playerId)
    for (const f of filas) {
      if (!f.jugador_ronda_id || !f.players) continue
      const rondaId = f.tournament_groups!.ronda_libre_id as string
      const { data: ronda, error: rErr } = await svc.from('rondas_libres').select('course_id, tees').eq('id', rondaId).maybeSingle()
      if (rErr || !ronda) throw rErr ?? new Error('tarjeta no encontrada')
      const r = ronda as { course_id: string | null; tees: string | null }
      const ctx = await contextoTeesDelTorneo(svc, r.course_id, f.tournament_groups?.tournaments?.tees ?? r.tees ?? null)
      const nombre = teeDeLaTarjetaDeTorneo(f.players, ctx)?.nombre
      if (!nombre) continue
      const { error: uErr } = await svc.from('ronda_libre_jugadores').update({ tees: nombre }).eq('id', f.jugador_ronda_id)
      if (uErr) throw uErr
    }
  } catch (err) {
    void captureError(err, { context: 'tabla-si-del-match.alinear-tee', level: 'error', meta: { playerId } })
    // Igual se intenta re-fijar: la tabla de SI no debe quedar peor que antes.
    await refijarTablaDeSiDelInscrito(svc, playerId)
    return 'pendiente'
  }
  return refijarTablaDeSiDelInscrito(svc, playerId)
}
