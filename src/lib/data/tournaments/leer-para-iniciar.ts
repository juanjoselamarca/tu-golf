// src/lib/data/tournaments/leer-para-iniciar.ts
//
// Lectura compartida por GET y POST de /api/torneos/[slug]/start: el torneo, sus
// aprobados y grupos, por qué no se puede iniciar (`motivo`) y quiénes jugarán
// sin índice (`sinIndice`). El GET la usa para la confirmación del panel; el POST,
// para validar antes de escribir. Una sola lectura = el aviso que ve el
// organizador y el chequeo del servidor no pueden divergir.

import { canchaDeLosTeesDelTorneo } from '@/golf/tournament-rounds'
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { leerConColumnaOpcional } from '@/lib/data/pg-errors'
import { ACCESS_UNAVAILABLE_MESSAGE, getTournamentAccess, type TournamentAccess } from '@/lib/data/tournaments/access'
import { inscritoAprobado, torneoSinEmpezar } from '@/golf/tournament-status'
import { resolveFormatoJuego } from '@/golf/formats'
import { hoyoDeSalidaEfectivo, hoyosDeLaRondaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'
import { fetchRoundPlayConfig } from '@/lib/data/tournaments/rounds'
import { contextoTeesDelTorneo } from '@/lib/data/tournaments/contexto-tees-del-torneo'
import { elTeeDecideElHcp, idsSinTee } from '@/golf/courses/jugadores-sin-tee'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import type { CruceConGrupo } from '@/golf/torneo/llave'
import { leerCrucesDeLaLlave } from '@/lib/data/tournaments/llave'
import {
  fetchStartGroups,
  START_PLAYER_SELECT,
  type StartGroup,
  type StartPlayer,
} from '@/lib/data/tournaments/startTournament'
import {
  jugadoresSinIndice,
  motivoCanchaSinLosHoyosDeSalida,
  motivoParaNoIniciar,
  soloAprobados,
  type JugadorSinIndice,
} from '@/lib/data/tournaments/motivo-para-no-iniciar'

export interface TorneoParaIniciar {
  id: string
  slug: string
  organizer_id: string
  status: string
  format: string | null
  formato_juego: string | null
  modo_juego: string | null
  /** El % con que puntúa la tarjeta (`rondaDeLaTarjetaDelGrupo`). */
  hcp_pct: number | null
  course_id: string | null
  course_name: string | null
  tees: string | null
  hole_count: number | null
  date_start: string | null
  date_end: string | null
  total_rounds: number | null
  courses: { nombre?: string } | null
  team_config: unknown
  hcp_calc_mode: string | null
  hoyo_inicio: number | null
  /** `tournaments.stableford_points` (20261219120000): la tarjeta de cada grupo la copia. Ausente sin la columna. */
  stableford_points?: unknown
  /** `tournaments.bracket_mode` si la base la tiene (`juegaConLlave`). */
  bracket_mode?: string | null
}

/** Lo que el inicio lee del torneo (más `stableford_points` si la base la tiene). */
const COLUMNAS_TORNEO_PARA_INICIAR =
  'id, slug, organizer_id, status, format, formato_juego, modo_juego, hcp_pct, course_id, course_name, tees, hole_count, date_start, date_end, total_rounds, team_config, hcp_calc_mode, hoyo_inicio, courses(nombre)'

export type LecturaParaIniciar =
  | {
      ok: true
      torneo: TorneoParaIniciar
      aprobados: StartPlayer[]
      /** Ya pasados por `soloAprobados`. */
      grupos: StartGroup[]
      /** Por qué no se puede iniciar (bloquea) o null. */
      motivo: string | null
      /** Aprobados sin índice en ninguna parte (NO bloquea: se avisa). */
      sinIndice: JugadorSinIndice[]
    }
  | { ok: false; status: number; error: string }

/**
 * El torneo por id con las columnas del inicio (lo que necesita una tarjeta de grupo, `materializarGrupoDelTorneo`), más
 * `stableford_points` y `bracket_mode` si la base los tiene. null = no existe. Lanza si la lectura falla.
 */
export async function leerTorneoParaMaterializar(svc: SupabaseClient, torneoId: string): Promise<TorneoParaIniciar | null> {
  const { data, error } = await leerConColumnaOpcional(
    (cols) => leerConColumnaOpcional((c) => svc.from('tournaments').select(c).eq('id', torneoId).maybeSingle(), cols, 'bracket_mode'),
    COLUMNAS_TORNEO_PARA_INICIAR,
    'stableford_points',
  )
  if (error) throw new Error((error as { message?: string }).message ?? 'no se pudo leer el torneo')
  return (data as unknown as TorneoParaIniciar | null) ?? null
}

export async function leerParaIniciar(
  svc: SupabaseClient,
  slug: string,
  userId: string,
): Promise<LecturaParaIniciar> {
  // Con `stableford_points` si la base ya la tiene: la tarjeta de cada grupo copia la tabla del torneo. Y con
  // `bracket_mode` si la tiene: sin la columna (20261220120000 sin aplicar), ningún torneo tiene llave.
  const { data: tournament, error: tErr } = await leerConColumnaOpcional(
    (cols) => leerConColumnaOpcional((c) => svc.from('tournaments').select(c).eq('slug', slug).single(), cols, 'bracket_mode'),
    COLUMNAS_TORNEO_PARA_INICIAR,
    'stableford_points',
  )

  if (tErr || !tournament) return { ok: false, status: 404, error: 'Torneo no encontrado' }
  const torneo = tournament as unknown as TorneoParaIniciar

  let access: TournamentAccess
  try {
    access = await getTournamentAccess(svc, torneo, userId)
  } catch (err) {
    void captureError(err, { context: 'start-tournament.acceso', level: 'error', meta: { slug } })
    return { ok: false, status: 503, error: ACCESS_UNAVAILABLE_MESSAGE }
  }
  if (!access.can('play.run')) {
    return { ok: false, status: 403, error: 'Solo el organizador puede iniciar el torneo' }
  }
  if (!torneoSinEmpezar(torneo.status)) {
    return { ok: false, status: 409, error: 'Solo se puede iniciar un torneo en borrador o con inscripciones abiertas' }
  }

  const [{ data: rawPlayers, error: pErr }, { groups: allGroups, error: gErr }, { data: categorias, error: cErr }] = await Promise.all([
    svc.from('players').select(START_PLAYER_SELECT).eq('tournament_id', torneo.id),
    fetchStartGroups(svc, torneo.id),
    // Los equipos de una copa (match play con dos categorías): cada match enfrenta a uno de cada uno.
    svc.from('categories').select('id, name').eq('tournament_id', torneo.id),
  ])
  // Sin esto, un error de lectura se veía como "0 jugadores" o "0 grupos" (o dejaba iniciar una copa mal armada).
  if (pErr || gErr || cErr) {
    void captureError(pErr ?? gErr ?? cErr, { context: 'start-tournament.leer', level: 'error', meta: { slug } })
    return { ok: false, status: 500, error: 'No se pudo leer el torneo. Intenta de nuevo.' }
  }

  const players = (rawPlayers || []) as unknown as StartPlayer[]
  const aprobados = players.filter((p) => inscritoAprobado(p.status))
  const grupos = soloAprobados(allGroups, aprobados)
  const formato = resolveFormatoJuego(torneo)
  // Los hoyos de la ronda 1 son los que arma el inicio (`fetchRoundPlayConfig`), no `hole_count` crudo: gate y armado
  // tienen que mirar el mismo número. La ronda 1 no va a la base (es el torneo mismo).
  const ronda1 = await fetchRoundPlayConfig(svc, torneo, 1)

  // Por el 10, la cancha tiene que tener los hoyos 10-18 cargados (motivo antes que el resto, como el hoyo de salida).
  let motivoCancha: string | null = null
  if (hoyoDeSalidaEfectivo(torneo.hoyo_inicio, ronda1.holeCount, formato) === 10) {
    const hoyosDeLaCancha = await hoyosCargadosDeLaCancha(svc, ronda1.courseId)
    if (hoyosDeLaCancha === 'error') {
      return { ok: false, status: 500, error: 'No se pudo leer la cancha del torneo. Intenta de nuevo.' }
    }
    motivoCancha = motivoCanchaSinLosHoyosDeSalida(
      hoyosDeLaRondaDelTorneo(torneo.hoyo_inicio, ronda1.holeCount, formato),
      hoyosDeLaCancha,
    )
  }

  // Sin tee, el HCP neto WHS no sale del tee que se juega (`motivoSinTee`): se leen los mismos tees que el panel
  // (los de la carta y su variante de género) y el mismo resolver decide quién no tiene ninguno.
  let sinTeeIds: string[] = []
  if (elTeeDecideElHcp(torneo.hcp_calc_mode, torneo.modo_juego)) {
    try {
      const { courseTees } = await contextoTeesDelTorneo(svc, canchaDeLosTeesDelTorneo(torneo), torneo.tees)
      sinTeeIds = idsSinTee(aprobados, courseTees, torneo.tees)
    } catch (err) {
      void captureError(err, { context: 'start-tournament.leer-tees', level: 'error', meta: { slug } })
      return { ok: false, status: 500, error: 'No se pudieron leer los tees de la cancha. Intenta de nuevo.' }
    }
  }

  // Con llave, sus cruces: el inicio exige que esté armada con los aprobados de ahora y cada match con su grupo.
  let llave: { cruces: CruceConGrupo[] } | undefined
  if (juegaConLlave(torneo.bracket_mode)) {
    try {
      llave = { cruces: await leerCrucesDeLaLlave(svc, torneo.id) }
    } catch (err) {
      void captureError(err, { context: 'start-tournament.leer-llave', level: 'error', meta: { slug } })
      return { ok: false, status: 500, error: 'No se pudo leer la llave del torneo. Intenta de nuevo.' }
    }
  }

  return {
    ok: true,
    torneo,
    aprobados,
    grupos,
    motivo: motivoCancha ?? motivoParaNoIniciar(formato, aprobados, grupos, torneo.team_config, {
      holeCount: ronda1.holeCount,
      organizerId: torneo.organizer_id,
      hoyoInicio: torneo.hoyo_inicio,
      totalRounds: torneo.total_rounds,
      hcpCalcMode: torneo.hcp_calc_mode ?? null,
      modoJuego: torneo.modo_juego,
      sinTeeIds,
      categorias: (categorias ?? []) as Array<{ id: string; name: string }>,
      llave,
    }),
    sinIndice: jugadoresSinIndice(aprobados, { format: formato, hcpCalcMode: torneo.hcp_calc_mode, modoJuego: torneo.modo_juego }),
  }
}

/**
 * Los números de hoyo que la cancha tiene CARGADOS en `course_holes`: con par y stroke index. Una fila con el número
 * pero sin par o sin SI no sirve para jugar (el par caería a 4 y el reparto de golpes al de la ida), así que cuenta
 * como faltante. Vacío sin cancha o sin catálogo; 'error' si falla la lectura.
 */
async function hoyosCargadosDeLaCancha(svc: SupabaseClient, courseId: string | null): Promise<number[] | 'error'> {
  if (!courseId) return []
  const { data, error } = await svc.from('course_holes').select('numero, par, stroke_index').eq('course_id', courseId)
  if (error) {
    void captureError(error, { context: 'start-tournament.leer-hoyos-cancha', level: 'error', meta: { courseId } })
    return 'error'
  }
  return ((data as Array<{ numero: number; par: number | null; stroke_index: number | null }> | null) ?? [])
    .filter((h) => h.par != null && h.stroke_index != null)
    .map((h) => Number(h.numero))
}
