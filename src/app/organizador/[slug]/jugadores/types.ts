// Tipos compartidos del panel de jugadores del organizador.
// Extraídos de JugadoresPanel.tsx para desacoplar los hooks del componente
// (evita imports circulares hook ↔ componente).

export interface Course {
  slope_rating: number
  course_rating: number
  par_total: number
  nombre?: string
}

/** Config de equipos heredada del wizard (tournaments.team_config JSONB). */
export interface TeamConfig {
  size: number
  formation_mode?: 'manual' | 'random' | 'by_handicap' | 'players_choose'
  // El handicap del equipo NO se lee de aquí: el JSONB puede traer la forma
  // vieja (`handicap_pct`). Quien lo necesite usa `leerTeamConfig`
  // (@/lib/draft/team-config-legacy).
  [key: string]: unknown
}

export interface Tournament {
  id: string
  name: string
  slug: string
  course_id: string
  status: string
  format?: string
  /** Foto del torneo (lo trae el `*` del panel): la lámina del encabezado. */
  cover_image_url?: string | null
  /** Formato real de juego si difiere de `format` (lo resuelve `resolveFormatoJuego`). */
  formato_juego?: string | null
  /** Match play con llave ('llave') o sin ella (lo trae el `*` del panel; `torneoConLlave` lo resuelve). */
  bracket_mode?: string | null
  /** 'neto' | 'gross' (lo trae el `*` del panel; `modoDeJuego` lo resuelve). */
  modo_juego: string | null
  /** Cupo máximo de inscritos. null = sin tope. Editable por el organizador. */
  max_players?: number | null
  team_config?: TeamConfig | null
  courses: Course
  course_name?: string
  tees?: string
  hole_count?: number
  date_start?: string
  total_rounds?: number
  rounds?: Array<{ tee_assignment_mode?: string }>
  /** 'whs': lo inscrito es el índice; 'raw' (torneos viejos): un hándicap ya convertido. */
  hcp_calc_mode?: string | null
  /**
   * Porcentaje del hándicap de juego (lo trae el `*` del panel; `hcpPctDelTorneo` lo resuelve). Obligatorio: el HCP
   * de juego del match (`useHcpDeJuegoDelMatch`) no puede caer al 100 % porque un caller no lo pasó.
   */
  hcp_pct: number | null
  /** El organizador (lo trae el `*` del panel): puede ser el anotador de un grupo. */
  organizer_id?: string
  /** Hoyo de salida, 1 o 10 (lo trae el `*` del panel): por ahora solo se inicia por el 1. */
  hoyo_inicio: number | null
  /**
   * «Primera salida» elegida al crear («HH:MM»; lo trae el `*` del panel). Ausente si la base todavía no tiene la columna
   * (migración 20261218120000): el panel parte de `HORA_DE_INICIO_POR_DEFECTO`.
   */
  first_tee_time?: string | null
}

/**
 * Formatos donde el grupo de salida ES el equipo (modelo elegido por PM).
 * Re-export de la fuente canónica en `@/golf/formats` (derivada de category 'team').
 */
export { isTeamFormat, TEAM_FORMAT_KEYS as TEAM_FORMATS } from '@/golf/formats'

export interface Category {
  id: string
  name: string
  handicap_min: number | null
  handicap_max: number | null
  default_tee_color?: string | null
  gender?: string | null
}

export interface Player {
  id: string
  user_id?: string
  /** Invitado sin cuenta: nombre tipeado por el organizador (profiles es null). */
  player_name?: string | null
  handicap_at_registration: number | null
  status: string
  /** Categoría del inscrito; en una copa es su lado (Junior/Senior). null = sin categoría. */
  category_id?: string | null
  profiles: { name: string; indice: number | null } | null
  /** `default_tee_color` y `gender` resuelven su tee como el motor (`resolvePlayerTee`). */
  categories: { name: string; default_tee_color?: string | null; gender?: string | null } | null
  /** Tee elegido a mano (null = hereda el de su categoría o el del torneo). */
  tee_id?: string | null
  /** `players.genero` ('M'|'F'), congelado al inscribirse. */
  genero?: string | null
}

export interface TournamentGroup {
  id: string
  name: string
  tee_time: string | null
  sort_order: number
  ronda_libre_id: string | null
  /** Hándicap del grupo escrito por el comité (`tournament_groups.handicap_comite`): el motivo para no iniciar lo valida. */
  handicap_comite?: number | null
  /** Quién anota la tarjeta del grupo (`tournament_groups.anotador_user_id`): el motivo para no iniciar lo valida. */
  anotador_user_id?: string | null
  /** `jugador_ronda_id`: su fila en la tarjeta del grupo, si el grupo ya se armó al iniciar. */
  players: Array<{ id: string; player_id: string; playerName: string; jugador_ronda_id?: string | null }>
}
