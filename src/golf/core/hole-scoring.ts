// src/golf/core/hole-scoring.ts
//
// FUENTE ÚNICA del puntaje de UN hoyo: golpes recibidos, neto y puntos.
//
// Por qué existe: Golfers+ tiene dos pantallas que escriben el score de un
// torneo — el scorer del organizador y el del jugador — y las dos persisten
// `net_score` y `points` con `POST /api/game`. Cada una calculaba esos dos
// números por su cuenta, y el del jugador lo hacía con el ÍNDICE CRUDO en vez
// del course handicap del gate: en un torneo `hcp_calc_mode='whs'` sobre cancha
// con slope ≠ 113 los dos guardaban netos distintos para el mismo golpe.
//
// La misma pregunta ("¿cuánto vale este hoyo para este jugador?") se contesta
// acá una sola vez. El handicap entra ya resuelto — quién lo resuelve es
// `resolveScoringCourseHcp`, el gate por torneo.

import { puntosStablefordHoyo, strokesRecibidosEnHoyo } from './scoring'
import type { TablaStableford } from './stableford-score'
import { mitadQueSeJuega } from './hoyos-jugados'
import { handicapQueJuega, type ModoJuego } from './rules'
import { isStablefordFormat, resolveFormatoJuego } from '@/golf/formats'
import {
  resolveScoringCourseHcp,
  type PlayerForCourseHcp,
  type TournamentForCourseHcp,
} from './compute-player-course-hcp'
import { parDeLosHoyosJugados } from './course-handicap'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

export interface CourseHandicapDeScoringArgs {
  /** `tournaments.hcp_calc_mode` — el gate. */
  mode: string | null | undefined
  player: PlayerForCourseHcp
  tournament: TournamentForCourseHcp
  courseTees: CourseTeeRow[]
  /**
   * Los hoyos de la RONDA, ya expandidos por `hoyosDeLaVuelta`.
   *
   * `par` acepta null porque así viene de `course_holes`: si esta firma fuera
   * más estrecha que `parDeLosHoyosJugados`, el caller con el catálogo crudo no
   * podría usar la canónica y terminaría componiendo a mano — justo lo que esta
   * función existe para impedir.
   */
  courseHoles: Array<{ numero: number; par: number | null }>
  holeCount: number
  /**
   * Porcentaje del handicap con que juega el torneo, YA pasado por
   * `hcpPctEfectivo` (scramble/foursome y gross → 100). Ver `resolveScoringCourseHcp`.
   */
  hcpPct: number
  /**
   * `tournaments.hoyo_inicio`. Un torneo de 9 por el 10 mide contra el par de 10-18 y con los ratings de la vuelta
   * (`back_*`). Default 1: la ida, como siempre.
   */
  hoyoInicio?: number
}

/**
 * FUENTE ÚNICA del course handicap con el que se reparten los golpes de un
 * torneo. Las tres rutas que escriben score la llaman: el scorer del
 * organizador, el del jugador y el fallback del servidor en `upsert_score`.
 *
 * Existe porque la composición —el gate más `parDeLosHoyosJugados`— estaba
 * escrita tres veces. Y el par no es un detalle: con el CR de 9 hoyos contra un
 * par de 18 la fórmula WHS devuelve course handicaps NEGATIVOS. Una copia que
 * se olvidara de partir el par no fallaría ruidosamente: repartiría golpes al
 * revés, en silencio, durante todo el torneo.
 */
export function courseHandicapDeScoring(args: CourseHandicapDeScoringArgs): number {
  const { mode, player, tournament, courseTees, courseHoles, holeCount, hcpPct, hoyoInicio = 1 } = args
  return resolveScoringCourseHcp(
    mode,
    player,
    tournament,
    courseTees,
    parDeLosHoyosJugados(courseHoles, holeCount, hoyoInicio),
    holeCount,
    hcpPct,
    mitadQueSeJuega(hoyoInicio, holeCount),
  )
}

export interface PuntajeDeHoyo {
  /** Golpes de handicap que el jugador recibe EN ESTE hoyo. */
  strokesRecibidos: number
  /** Gross menos los golpes recibidos. Es el valor que se persiste. Es NETO
   *  también en un torneo gross: alimenta el tab "Neto" del board. */
  neto: number
  /** Puntos stableford con los golpes que la modalidad pone en juego (gross →
   *  ninguno). 0 en cualquier otro formato — nunca un número inventado. */
  puntos: number
}

/**
 * El formato del torneo, en cualquiera de las dos formas en que llega:
 * la clave ya resuelta, o la fila con sus dos columnas (`formato_juego`
 * canónica + `format` legacy, que en prod discrepan en 4 torneos).
 */
export type FormatoDelHoyo =
  | string
  | null
  | undefined
  | { formato_juego?: string | null; format?: string | null }

export interface PuntajeDeHoyoArgs {
  gross: number
  par: number
  /**
   * El handicap con el que se REPARTEN los golpes. Es el course handicap que
   * devuelve `resolveScoringCourseHcp`, NO el índice del jugador. El nombre es
   * explícito a propósito: mientras el parámetro se llamó `handicapIndex`, los
   * call sites le pasaron índices durante meses sin que nada chillara.
   */
  courseHandicap: number
  strokeIndex: number
  holeCount: number
  formato: FormatoDelHoyo
  /**
   * `tournaments.modo_juego`. Obligatorio a propósito: en Stableford Gross los
   * puntos se cuentan contra el par, sin golpes (R&A Regla 21.1), y mientras
   * este dato no viajaba los tres caminos que escriben `points` los persistían
   * en neto. null/undefined = gross (`handicapQueJuega`).
   */
  modo: ModoJuego | string | null | undefined
  /**
   * Los puntos del torneo (`tablaStablefordDelTorneo`; en el servidor, `LegacyHcpContext.tablaStableford`). Ausente =
   * la oficial R&A. Los que muestran y el que firma tienen que pasar la MISMA.
   */
  tablaStableford?: TablaStableford
}

function esStableford(formato: FormatoDelHoyo): boolean {
  if (formato == null) return false
  if (typeof formato === 'string') return isStablefordFormat(formato)
  return isStablefordFormat(resolveFormatoJuego(formato))
}

/**
 * Filas de `hole_scores` → `{ "<hoyo>": golpes }`. FUENTE ÚNICA del mapa
 * hoyo→gross de una ronda de torneo: un hoyo sin golpes (`gross_score` null) no
 * entra. Las claves son el número de hoyo como texto (lo que lee
 * `marcadorEnCursoGWI`); indexar con un número funciona igual.
 */
export function grossPorHoyo(
  holeScores: ReadonlyArray<{ hole_number: number; gross_score: number | null }>,
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const hs of holeScores) if (hs.gross_score != null) out[String(hs.hole_number)] = hs.gross_score
  return out
}

export function puntajeDeHoyo(args: PuntajeDeHoyoArgs): PuntajeDeHoyo {
  const { gross, par, courseHandicap, strokeIndex, holeCount, formato, modo, tablaStableford } = args

  const strokesRecibidos = strokesRecibidosEnHoyo(courseHandicap, strokeIndex, holeCount)

  return {
    strokesRecibidos,
    neto: gross - strokesRecibidos,
    puntos: esStableford(formato)
      ? puntosStablefordHoyo(gross, par, handicapQueJuega(modo, courseHandicap), strokeIndex, holeCount, tablaStableford)
      : 0,
  }
}
