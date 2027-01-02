// src/app/torneo/[slug]/en-vivo/types.ts
// Interfaces compartidas para el Live polimorfico del torneo.
// Estos tipos describen la "vista" en vivo, agnostica del schema crudo de Supabase.
// Los simulators (src/lib/draft/simulators/*) y el motor de scoring deberan
// proyectar sus salidas a estas formas antes de pasarlas a los leaderboards.

import type { TablaStableford } from '@/golf/core/stableford-score'

export type LiveFormat =
  | 'stroke_play'
  | 'stableford'
  | 'best_ball'
  | 'scramble'
  | 'match_play'
  | 'foursome'

export type LiveMode = 'gross' | 'neto'

/** Un hoyo de la tarjeta: lo justo para pintarla. */
export interface HoyoDeLaTarjeta { numero: number; par: number; stroke_index: number }

export interface LivePlayer {
  id: string
  name: string
  category_name?: string
  /** Índice de inscripción. Ausente en la vista pública de un torneo neto (`vistaPublica.soloBruto`): de él se deduce el neto. */
  handicap_index?: number
  /** No tiene hándicap (que no es «oculto a este visor»): compite solo en gross. */
  sin_indice?: true
  scores_per_hole: number[] // length = hole_count; usar NaN/0 para holes no jugados segun convencion del caller
  gross_total: number
  net_total?: number // si modo = neto
  points_total?: number // si formato = stableford
  vs_par: number
  thru: number // hoyos jugados (0..hole_count)
  /** Con quién empata (`Player.claveEmpate` del motor): misma clave = "T". `null` = sin posición.
   *  `undefined` = respuesta cacheada de antes de la clave: la tabla cae a comparar el score. */
  clave_empate?: string | null
  /**
   * Lo que necesita su tarjeta además de `scores_per_hole`: el hándicap que reparte golpes (entero; `null` = no tiene)
   * y la ronda de esos scores. Ausente: respuesta armada antes de que existiera, la fila no se abre.
   */
  tarjeta?: { hcp: number | null; ronda: number }
  /** The tournament player (`players.id`) to follow from this row: only where the board lets follow a player. */
  follow_player_id?: string
}

export interface LiveTeam {
  id: string
  name: string
  players: LivePlayer[]
  team_scores_per_hole: number[]
  team_total: number
  vs_par: number
  thru: number
  /** Hora de salida del equipo (ISO, `tournament_groups.tee_time`): va en Thru mientras no juega ningún hoyo. */
  salida?: string | null
  /** The group to follow this team by (`followableGroupByTeam`): absent when its card is not the team alone. */
  follow_group_id?: string
  /** Clave de empate del motor (`rankTeamsWithCountback`): misma clave = "T"; null = no salió;
   *  undefined = respuesta cacheada sin clave (se cae a comparar vs_par). */
  clave_empate?: string | null
  /** Modo con que se calcularon `team_total`/`vs_par` (el de la vista). Ausente en respuestas viejas. */
  modo?: 'gross' | 'neto'
  /** Bruto del equipo (público siempre): la columna GROSS del tablero neto. */
  gross_total?: number
  gross_vs_par?: number
  /**
   * Handicap del equipo: SOLO en modo neto (la vista bruta no lleva handicap ni neto, decisión 08-oct). `null` = el
   * equipo no tiene número guardado: se muestra «HCP —», nunca «HCP 0».
   */
  hcp_equipo?: number | null
  /**
   * Golpes que la pareja recibió en los hoyos ya jugados (`golpesJugados`, reparto por SI del motor). SOLO en modo
   * neto, como `hcp_equipo`. `gross_vs_par − golpes_jugados` es el neto por SI de lo jugado (el mismo `vs_par`): desde
   * ahí el GWI del Padre-Hijo proyecta los hoyos que faltan, en neto.
   */
  golpes_jugados?: number
  /** Hoyo a hoyo del equipo para su tarjeta: número, par y golpes brutos (null = sin jugar). */
  hoyos?: Array<{ numero: number; par: number; gross: number | null }>
}

export interface LiveMatch {
  id: string
  player_a: LivePlayer
  player_b: LivePlayer
  status: 'in_progress' | 'completed' | 'pending'
  result?: string // ej. "3&2", "AS", "1UP"
  current_hole?: number
}

export interface LiveTournament {
  id: string
  slug: string
  name: string
  format: LiveFormat
  modo: LiveMode
  hole_count: number
  total_rounds: number
  par_total: number
  course_name?: string
  /**
   * Status ESCRITO tal cual (draft|open|in_progress|closed|published, y los históricos).
   * No se normaliza: el label sale de `badgeDelTorneo` (status + fechas), que distingue
   * "Cerrado" de "Publicado" para el organizador y no dice "en vivo" a un open.
   */
  status: string | null
  /** Fechas del torneo (YYYY-MM-DD): con el status alimentan `estadoDelTorneo` en la cabecera. */
  date_start: string | null
  date_end: string | null
  /**
   * "En vivo" (torneoEnVivo) — fuente única de liveness, la misma de la portada
   * del evento: iniciado (aunque la fecha sea mañana) y no finalizado por fecha.
   * Uno olvidado en in_progress NO está en vivo. Decide navy vs claro.
   */
  live: boolean
  /**
   * Stableford con tabla propia (`juegaConPuntosPropios`): la cabecera suma «· puntos propios». Ausente en una
   * respuesta armada antes de que existiera (= no).
   */
  puntosPropios?: boolean
  /** Su tabla, para los puntos por hoyo de la tarjeta. Solo con `puntosPropios`: ausente, la oficial. */
  tablaStableford?: TablaStableford
  /** «Hándicap al 80 %» (`etiquetaHcpPct`). Solo si no es al 100 %: la tarjeta reparte menos palos que el HCP de la fila. */
  etiquetaHcpPct?: string
}

// Forma generica de un score "crudo" tal como viene de la tabla hole_scores en Supabase.
// El hook useLiveScores devuelve LiveScore[]; la transformacion a LivePlayer/LiveTeam
// vive en componentes/transformers downstream (no en este modulo).
export interface LiveScore {
  id: string
  round_id: string
  hole_number: number
  gross_score: number | null
  // Campos opcionales que pueden existir segun migracion del schema:
  status?: 'pending' | 'loaded' | 'confirmed' | 'corrected' | 'provisional'
  source?: 'manual_player' | 'manual_organizer' | 'garmin' | 'garmin_provisional'
  updated_at?: string
}
