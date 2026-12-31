// ─── Ronda Types ──────────────────────────────────────────────────────────
// Tipos compartidos entre las páginas de ronda-libre.
// Lift-and-shift desde inline declarations; UNION superset — todos los
// campos existentes en cualquier call site están presentes aquí, marcados
// como opcionales si no existían en todos los lugares.
//
// NO MODIFICAR la forma de los tipos sin verificar los call sites:
//   - src/app/ronda-libre/[codigo]/page.tsx
//   - src/app/ronda-libre/[codigo]/score/page.tsx
//   - src/app/ronda-libre/[codigo]/score-grupo/page.tsx

import type { ModoJuego, FormatoJuego } from '@/golf/core/rules'
import type { FichaDeLaRonda } from '@/golf/courses/club-oficial'

export type { ModoJuego, FormatoJuego }

/** Jugador dentro de una ronda libre (union superset). */
export interface Jugador {
  id: string
  nombre: string
  user_id: string | null
  scores: Record<string, number>
  handicap?: number | null
  /**
   * `true` = el `handicap` lo gobierna la inscripción de un torneo. OBLIGATORIO en el
   * tipo: los predicados `indiceVieneDelPerfil`/`handicapOcultoSinSesion` la necesitan y
   * todo select que alimente una `RondaLibre` tiene que traerla.
   */
  handicap_de_inscripcion: boolean | null
  tees?: string | null
  /** Skins: la X de la tarjeta (crudo de la base). La vista en vivo la trae para refrescar la tabla al marcar una X. */
  fuera_del_hoyo?: unknown
}

/** Hoyo de la cancha (usado en [codigo]/page.tsx). */
export interface CourseHole {
  numero: number
  par: number
  stroke_index: number
}

/** Datos del hoyo en score/score-grupo (incluye yardaje). */
export interface HoleData {
  numero: number
  par: number
  stroke_index: number
  /** Yardaje legacy — fallback cuando no hay yardajes por tee. */
  yardaje: number | null
  /** Yardajes por color de tee — permite que cada jugador vea la distancia de SU tee en canchas multi-loop. */
  yardajes?: {
    negras?: number | null
    azul?: number | null
    blanco?: number | null
    rojo?: number | null
  }
}

/**
 * Selecciona el yardaje correcto según el tee del jugador.
 * Devuelve solo el yardaje del tee del jugador. Sin fallback a otros tees:
 * mostrar el yardaje de varones a una jugadora desde rojo es información errónea.
 */
export function getYardajeForTee(hole: HoleData | undefined | null, tee: string | null | undefined): number | null {
  if (!hole) return null
  if (!hole.yardajes) return null
  const t = (tee || '').toLowerCase()
  let key: keyof NonNullable<HoleData['yardajes']> | null = null
  // Aliases defensivos para datos externos / snapshots viejos.
  if (t === 'negras' || t === 'black' || t === 'campeonato' || t === 'negro') key = 'negras'
  else if (t === 'blue' || t === 'azul') key = 'azul'
  else if (t === 'white' || t === 'blanco') key = 'blanco'
  else if (t === 'red' || t === 'rojo') key = 'rojo'
  return key ? (hole.yardajes[key] ?? null) : null
}

/** Ronda libre (union superset entre [codigo], score y score-grupo). */
export interface RondaLibre {
  id:                    string
  codigo:                string
  course_name:           string
  course_id:             string | null
  /** La ficha de la cancha enlazada, para nombrar el club. Solo la trae la vista en vivo (`COLUMNAS_RONDA_EN_VIVO`). */
  ficha?:                FichaDeLaRonda | null
  tees:                  string
  holes:                 number
  fecha:                 string
  estado:                string
  modo_juego:            ModoJuego
  formato_juego:         FormatoJuego
  /** Timba libre: `{ config, jugadorIds }` (lo lee `leerReglasGuardadas`). Solo lo trae el scorer de grupo, con sesión (`COLUMNAS_RONDA_SCORER_CON_REGLAS`; anon no la lee). */
  reglas_juego?:         unknown
  /** Skins: la X de cada tarjeta (`fuera_del_hoyo`). Solo la trae el scorer de grupo (`COLUMNAS_RONDA_SCORER_CON_REGLAS`); se lee con `fueraDesdeLaRonda`. */
  jugadores_fuera?:      { id: string; fuera_del_hoyo: unknown }[]
  hoyo_inicio?:          number | null
  admin_mode?:           boolean
  admin_user_id?:        string
  /** Tarjeta de torneo: sube con cada cambio de anotador (`cambiar_anotador_de_grupo`). Solo con sesión (`COLUMNAS_RONDA_SCORER_CON_REGLAS`). */
  anotador_turno?:       number
  /** Tarjeta de torneo: quienes la anotaron antes (sus golpes tardíos los revisa el organizador). Solo con sesión. */
  anotadores_previos?:   string[]
  /** Grupos de torneo que apuntan a esta ronda (`soloLaAnotaSuAnotador`). Solo lo trae el scorer de grupo. */
  grupos_de_torneo?:     { id: string }[]
  /** Tarjeta de torneo: cuándo el organizador usó golpes que llegaron tarde (`COLUMNA_SELLO_TARDIOS`). Solo el scorer de grupo. */
  tardios_usados_at?:    string | null
  es_demo?:              boolean
  creador_id?:           string
  /** Not a column: accounts the base confirmed with `is_ronda_manager` (`isRondaManager`). Only the group scorer sets it. */
  manager_user_ids?:     string[]
  recorridos?:           string[] | null
  /** Handicap de juego: % del course handicap con que puntúa (`hcpPctDeRonda`). 100 salvo tarjetas de torneo. */
  hcp_pct?:              number | null
  /**
   * Puntos Stableford propios de la tarjeta (`rondas_libres.stableford_points`, copiados del torneo al iniciar). Se lee
   * SIEMPRE con `tablaStablefordDeLaRonda` (null o ausente = la oficial). Ausente si la base no tiene la columna.
   */
  stableford_points?:    unknown
  /** Drives mínimos por jugador del scramble de club (`@/golf/formats/drives-scramble`). `null`/ausente = sin drives. */
  drives_minimo?:        number | null
  ronda_libre_jugadores: Jugador[]
}

/** Rol del usuario en la vista live ([codigo]/page.tsx). */
export type Role = 'espectador' | null

/** Evento del timeline en la vista live ([codigo]/page.tsx). */
export type TimelineEvent = {
  jugador: string
  hole: number
  score: number
  diff: number
  timestamp?: number // epoch ms approximation for relative time
}
