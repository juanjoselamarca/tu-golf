// src/app/torneo/[slug]/types.ts
//
// Shapes de las queries Supabase consumidas por esta vista. Aislados acá
// para que page.tsx no defina tipos y los hooks/loaders sean estables.

import type { ModoJuego, FormatoJuego } from '@/golf/core/rules'

export interface DBPlayer {
  id: string
  /** Dueño de la inscripción (null si es invitado sin cuenta). Lo necesita el
   *  relleno de `profiles.name` para el visor anónimo (`nombresDePerfil`).
   *  Opcional: los fetch que no lo traen no rellenan nombre. */
  user_id?: string | null
  handicap_at_registration: number | null
  player_name: string | null
  profiles: { name: string; indice: number | null } | null
  /** `players.genero` ('M'|'F'), congelado al inscribirse: elige el tee de la
   *  fila VARONES o DAMAS. Opcional: los fetch que no lo traen no desambiguan. */
  genero?: string | null
  /** FK de categoría — la usa el filtro por categoría del board en vivo. */
  category_id?: string | null
  /** Tee asignado por el organizador. Define el slope/CR con el que se resuelve
   *  el course handicap del jugador (mismo fallback que usa el scorer en cancha).
   *  Opcional: los fetch que no lo traen caen al tee global / ratings de cancha. */
  tee_id?: string | null
  /** Categoría del jugador. `default_tee_color` es el eslabón "category" del
   *  fallback de tee (`resolvePlayerTee`): con canchas distintas por ronda, el
   *  match es por NOMBRE en la cancha de cada ronda. Opcional: los fetch que
   *  no lo traen caen al tee global. */
  categories: { name: string; default_tee_color?: string | null; gender?: string | null } | null
  rounds: {
    id: string
    status: string
    total_gross: number
    total_net: number
    total_points: number
    round_number: number
    hole_scores: { hole_number: number; gross_score: number | null }[]
  }[]
}

export interface DBTournament {
  id: string
  /** `tournaments.stableford_points` (con `*`; ausente sin la columna). Se lee con `tablaStablefordDelTorneo`. */
  stableford_points?: unknown
  /** `tournaments.desempate` (con `*`; `undefined` sin la columna). Se lee con `desempateDelTorneo`. */
  desempate: string | null | undefined
  name: string
  slug: string
  format: string
  hole_count: number
  /** 1 o 10 (#932): un torneo de 9 por el 10 juega 10-18. */
  hoyo_inicio: number | null | undefined
  total_rounds: number
  modo_juego: ModoJuego | null
  formato_juego: FormatoJuego | null
  date_start: string | null
  date_end: string | null
  status: string
  codigo: string | null
  afecta_estadisticas: boolean | null
  es_demo: boolean | null
  cover_image_url: string | null
  max_players: number | null
  organizer_id: string | null
  description: string | null
  /** Cancha de la RONDA 1 (las rondas 2..N viven en `tournament_rounds`). */
  course_id: string | null
  tees: string | null
  hcp_calc_mode: string | null
  /** `tournaments.hcp_pct`. Leer SIEMPRE vía `hcpPctDelTorneo` (scramble/foursome y gross → 100). */
  hcp_pct: number | null
  courses: {
    id: string
    nombre: string
    ciudad: string
    par_total: number
    slope_rating: number
    course_rating: number
    /** Club FedeGolf de la cancha: con él `clubOficial` no depende de cómo venga escrito el nombre. */
    fedegolf_club_id: number | null
  } | null
}

export interface DBTournamentGroupRow {
  id: string
  ronda_libre_id: string | null
  name: string
  tee_time: string | null
  sort_order: number | null
  /** `jugador_ronda_id`: la tarjeta de ronda libre del inscrito (enlace para saber si está WD/DQ, #813). */
  tournament_group_players: { player_id: string; jugador_ronda_id?: string | null }[]
}

export interface DBRondaLibreJugador {
  id: string
  nombre: string
  user_id: string | null
  scores: Record<string, number> | null
  /**
   * Handicap del jugador para el cálculo de neto/stableford en la tabla.
   * `fetchRondaLibreJugadores` lo trae como ÍNDICE (lo que guarda el productor);
   * `fetchRondaLibreJugadoresConCourseHcp` lo resuelve a COURSE HANDICAP por tee
   * para que la tabla coincida con la tarjeta en cancha (que usa course handicap).
   */
  handicap: number | null
  /**
   * Índice crudo (sin convertir), conservado por `...ConCourseHcp` para el GWI live
   * tracker, cuya varianza se modela por índice de skill, no por course handicap.
   * Undefined en el fetch plano (el builder cae a `handicap`).
   */
  handicap_index?: number | null
  /**
   * Course handicap COMPLETO (18h) para MOSTRAR en la columna HCP del board.
   * `...ConCourseHcp` lo resuelve a 18h aunque la ronda sea de 9h (el de scoring,
   * `handicap`, se queda en 9h). Undefined en el fetch plano → la UI cae a `handicap`.
   */
  handicap_display?: number | null
  /**
   * Marca de la fila: el `handicap` lo gobierna la inscripción del torneo
   * (`filaDeHandicapDeTorneo`). La traen los dos fetch; la usan los predicados de
   * `@/golf/ronda-libre/permisos`.
   */
  handicap_de_inscripcion: boolean | null
  /**
   * `true` = su handicap no se le MUESTRA a un visor sin sesión (`handicapOcultoSinSesion`:
   * jugador con cuenta cuyo índice sale del perfil o de su inscripción; de ahí se deduce
   * el índice) — `filaPublica`. Undefined en el fetch plano.
   */
  handicap_oculto_sin_sesion?: boolean
  tees: string | null
  ronda_id: string
}

export interface DBWithdrawnPlayer {
  user_id?: string | null
  status: 'withdrawn' | 'disqualified'
  status_reason: string | null
  player_name: string | null
  profiles: { name: string } | null
}

export interface WithdrawnEntry {
  name: string
  status: 'withdrawn' | 'disqualified'
  reason: string | null
  /** Tarjeta (o equipo) del pie; los filtros de /en-vivo la usan. Sin él (legacy), no hay id. */
  id?: string
  /** Grupo de salida, para el filtro de grupo y "Solo mi grupo" de /en-vivo. */
  group_id?: string | null
  /**
   * Score al retirarse, en la unidad de la tabla para este visor: puntos Stableford
   * (`esPuntos`) o vs par. Sin esto (legacy, o sin hoyos jugados) el pie va sin score.
   */
  score?: { valor: number; esPuntos: boolean; grossTotal: number | null; hoyos: number }
}

/**
 * Fila de podio / resultados para compartir (individual o equipo). Fuente única del tipo:
 * la usan TournamentPodium, ResultsShareCard y ShareResultsButton.
 */
export interface PodiumEntry {
  /** Número del lugar (medalla, color). Con empate, el mismo para los empatados. */
  pos: number
  /** Lo que se muestra: "1", "T2". */
  etiqueta: string
  name: string
  score: string
}

export interface TeamPodiumEntry {
  /** Número del lugar (medalla, color). Con empate, el mismo para los empatados. */
  pos: number
  /** Lo que se muestra: "1", "T2". */
  etiqueta: string
  name: string
  /** Integrantes del equipo formateados ("Juan / Pedro"). Vacío si no hay nombres. */
  members: string
  /** Score ya formateado en el modo del torneo: vs-par (E/+n/-n) o "N pts" (stableford). */
  score: string
}

export interface ResultadoIndividual {
  name: string
  score: number
  etiqueta: string
}

export interface TournamentResultados {
  /**
   * Primer y segundo LUGAR de cada ranking, mejor primero y con TODOS sus empatados («T1», «T1», «T1»): se corta por
   * lugar, nunca por filas, para no dejar afuera a un ganador. Vacío en un torneo por equipos.
   */
  gross: ResultadoIndividual[]
  neto: ResultadoIndividual[]
  /** Stableford: el `score` de cada lugar son PUNTOS (de su vista), no golpes. `avgField` sigue en golpes brutos. */
  porPuntos?: boolean
  avgField: number
  totalEagles: number
  totalBirdies: number
  /**
   * Podio de parejas para torneos por equipos (scramble/foursome/best_ball).
   * Si está presente, el podio individual (gross/neto) va vacío y la UI muestra
   * el podio de equipos. `null`/`undefined` = torneo individual.
   */
  teamPodium?: TeamPodiumEntry[] | null
}
