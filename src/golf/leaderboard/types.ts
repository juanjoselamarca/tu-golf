// src/golf/leaderboard/types.ts
//
// Tipos compartidos para la construcción de leaderboards de torneo.
// El motor calcula gross y neto en paralelo: la UI decide cuál renderizar
// (vía tab Gross/Neto, salvo match_play donde el modo es exclusivo).

import type { EscalaDelHcpVisible } from '@/golf/torneo/hcp-visible-del-torneo'
import type { ModoJuego, FormatoJuego } from '@/golf/core/rules'
import type { Desempate } from '@/golf/core/desempate'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { TablaStableford } from '@/golf/core/stableford-score'

/** Las dos vistas del board de un torneo individual. */
export type VistaDelBoard = 'gross' | 'neto'

/** Los puntos Stableford de una vista: el total y el detalle por hoyo de la tarjeta que se muestra. */
export interface PuntosDeLaVista {
  total: number
  porHoyo: number[]
}

export interface LeaderboardEntry {
  name: string
  /** Course handicap de SCORING (9h en rondas de 9h: reparte strokes/neto). Con `sinIndice` no se lee ni se publica. */
  handicap: number
  /**
   * No tiene hándicap (null, no 0: un scratch sí tiene). Compite solo en gross: `rankEntries` lo deja fuera de toda
   * clasificación neta y no publica su hándicap, su neto ni sus puntos netos.
   */
  sinIndice?: boolean
  /**
   * El número que el jugador RECONOCE como su handicap — el que va en la columna
   * HCP. Nunca es el de scoring: en una vuelta de 9 hoyos mostrar la mitad (8 en
   * vez de 15) no significa nada para quien mira el board.
   *
   * En los dos caminos (ronda libre y torneo) es el hándicap de cancha del jugador: a 18 hoyos salvo en las copas de
   * 9, al 100 % y siempre ENTERO. El decimal es del índice, que no va en una columna HCP (Juanjo, 1-ene). Opcional:
   * cae a `handicap`.
   */
  hcpDisplay?: number
  grossTotal: number
  netTotal: number
  stablefordTotal: number
  /** Puntos stableford por hoyo (solo formato stableford). */
  stablefordScores?: number[]
  /**
   * Puntos Stableford de cada VISTA del board (solo formato stableford): `gross` sin hándicap, `neto` con el
   * course handicap completo. En un Stableford las vistas Gross y Neto se clasifican por estos puntos, nunca por
   * golpes contra el par (`rankingsDeLasVistas`). `stablefordTotal`/`stablefordScores` son los de la modalidad.
   */
  stablefordPorVista?: Record<VistaDelBoard, PuntosDeLaVista>
  /** Score vs par para el modo elegido por el torneo (mostrado en TournamentTabs). */
  vsPar: number
  holesPlayed: number
  /**
   * Par acumulado de los hoyos REALMENTE jugados (`parOfPlayedHoles`). Es la
   * referencia contra la que se mide "a par" mientras la vuelta está a medias:
   * usar el par de la vuelta completa pinta al que jugó menos como líder.
   * Opcional por compatibilidad; si falta, `rankEntries` cae a `parTotal`.
   */
  parPlayed?: number
  /** ID del jugador en su tabla de origen. Permite a la UI enlazar/filtrar. */
  id?: string
  /** Cantidad de rondas con datos para este jugador. Multi-round: vsPar =
   *  cumulNet - parTotal * roundsPlayed. Default 1 para torneos single-round. */
  roundsPlayed?: number
  /** Categoría legible para Player.cat. Si no se especifica, 'General'. */
  cat?: string
  scores: (number | null)[]
  /**
   * Golpes NETOS por hoyo de la misma tarjeta que `scores` (bruto menos los golpes recibidos en ese hoyo). Es lo que
   * compara el desempate de un ranking neto: con el bruto ganaba el de menor hándicap. Si falta alguno, un empate en neto queda empatado: nunca se desempata con el bruto.
   */
  netScores?: (number | null)[]
  /**
   * `round_number` de la ronda a la que pertenece `scores` (la última jugada).
   * En un torneo multi-ronda con canchas distintas, la tarjeta se pinta contra
   * el par de ESA ronda, no el de la ronda 1. Ausente = ronda 1 / una ronda.
   */
  latestRound?: number
  status: 'live' | 'F'
  tieAnnotation?: string
}

export interface CourseHole {
  numero: number
  par: number
  stroke_index: number
  /** Hoyo del catálogo del que salió (`hoyosDeLaVuelta`). `null` = la cancha no lo tiene y se completó a par 4. */
  origen?: number | null
}

export interface TourneyStats {
  bestName:    string
  bestNet:     number
  avgNet:      number
  eagles:      number
  birdies:     number
  /** `courseId`: la cancha del hoyo — en multi-cancha el "hoyo 1" más difícil y
   *  el más fácil pueden ser el 1 de A y el 1 de B; sin la cancha la UI no
   *  podría decirlo. null = cancha desconocida (torneo sin cancha). */
  hardestHole: { hole: number; avg: number; courseId: string | null } | null
  easiestHole: { hole: number; avg: number; courseId: string | null } | null
}

/**
 * Todo lo que hace falta para resolver el COURSE HANDICAP de un jugador de torneo
 * con el MISMO motor que el scorer del organizador (`resolveScoringCourseHcp`).
 *
 * Existe porque el board público repartía golpes con el ÍNDICE crudo mientras la
 * tarjeta en cancha ya repartía con el course handicap WHS: en una vuelta de 9
 * hoyos el board daba ~2× los golpes de la tarjeta y las dos pantallas del mismo
 * torneo mostraban netos distintos. Un concepto, una fuente: acá viajan los datos,
 * la CUENTA es la de `@/golf/core/compute-player-course-hcp`, sin copiarla.
 */
export interface LegacyHcpContext {
  /** `tournaments.hcp_calc_mode`. Sólo 'whs' convierte; cualquier otro valor deja
   *  el índice crudo — es el gate que congela los torneos viejos/en curso. */
  mode: string | null
  /** `tournaments.tees` — tee global del torneo (último escalón del fallback). */
  tees: string | null
  /** Ratings de la cancha del torneo (fallback si el tee del jugador no resuelve). */
  course: { par_total: number; slope_rating: number; course_rating: number } | null
  /** Tees del catálogo de esa cancha, para resolver el tee por jugador. */
  courseTees: CourseTeeRow[]
  /** Handicap de juego del torneo (`tournaments.hcp_pct`) YA pasado por
   *  `hcpPctEfectivo`: scramble/foursome, gross y torneos sin el dato → 100. */
  hcpPct: number
  /** En qué escala se MUESTRA el HCP del torneo (`escalaDelHcpVisible` sobre la fila completa). No reparte golpes. */
  escala: EscalaDelHcpVisible
  /**
   * La tabla del torneo (`tablaStablefordDelTorneo`) para el que FIRMA (`/api/game`). Los boards no la leen de acá
   * sino de `TournamentLeaderboardContext.tablaStableford`, que existe también en el camino de ronda libre.
   */
  tablaStableford?: TablaStableford
}

/**
 * Lo que cambia de una ronda a otra cuando un torneo multi-ronda juega cada
 * ronda en una cancha distinta: par, hoyos, catálogo y ratings/tees. Es un
 * subconjunto de `TournamentLeaderboardContext` a propósito — el modo y el
 * formato son del torneo, no de la ronda.
 */
export interface RoundLeaderboardContext {
  parTotal: number
  totalHoyos: number
  courseHoles: CourseHole[]
  hcp?: LegacyHcpContext | null
  /** `courses.id` de la cancha en que se juega. Agrupa las stats por hoyo:
   *  A,B,A,B son DOS canchas, no cuatro rondas. */
  courseId?: string | null
}

export interface TournamentLeaderboardContext extends RoundLeaderboardContext {
  modoJuego: ModoJuego
  formatoJuego: FormatoJuego
  /** Qué hace el torneo con un empate (`desempateDelTorneo`). Obligatorio: un caller que lo olvida no compila. */
  desempate: Desempate
  /**
   * Contexto PROPIO de las rondas que se juegan en otra cancha (o con otra
   * cantidad de hoyos) que la ronda 1, por `round_number`. Las rondas que no
   * están acá usan el contexto base (el de la ronda 1). Vacío o ausente en un
   * torneo de una ronda o en uno que repite cancha: cero cambio de conducta.
   *
   * Fuente: `fetchRoundContexts` en `lib/data/tournaments/leaderboard.ts`.
   */
  rounds?: ReadonlyMap<number, RoundLeaderboardContext> | null
  /**
   * Con qué puntos se cuenta el Stableford del torneo (`tablaStablefordDelTorneo`). Es del TORNEO, no de la ronda: los
   * dos motores (legacy y ronda libre) la leen solo de acá. Ausente = la oficial R&A.
   */
  tablaStableford?: TablaStableford
}
