// src/lib/mi-golf/types.ts

// Tipos de golf: viven en src/golf/stats (fuente única); aquí solo se re-exportan para las vistas.
export type { Tendencia } from '@/golf/stats/tendencia-diferencial'
export type { Nivel, NivelNombre } from '@/golf/stats/categoria'

export type InsightSource = 'stat' | 'comparativa' | 'benchmark' | 'fallback'

export type Insight = {
  source: InsightSource
  titulo: string
  detalle?: string
  href?: string
}

export type Tournament = {
  id: string
  name: string
  slug: string
  status: string
  date_start: string | null
  /** Última fecha si es de varios días; con status y date_start alimenta `estadoDelTorneo`. */
  date_end?: string | null
  /** `fedegolf_club_id`: solo donde se pide (Mi Golf), para el nombre oficial del club. */
  courses?: { nombre: string; fedegolf_club_id?: number | null } | null
  /** Solo en los torneos que organiza: estados de los inscritos, para `contarInscritos`. */
  players?: { status: string | null }[]
}

export type RondaLibre = {
  id: string
  codigo: string
  course_name: string
  fecha: string | null
  estado: string
  /** Hoyos de la ronda (9 o 18) y hoyo en que parte; la base los trae con default 18 y 1. */
  holes: number | null
  hoyo_inicio: number | null
  formato_juego: string | null
  /** Id del usuario como jugador de esta ronda (`ronda_libre_jugadores.id`), si juega en ella. */
  miJugadorId?: string | null
}

export type HistoricalRound = {
  id: string
  total_gross: number | null
  course_name: string | null
  played_at: string | null
  diferencial: number | null
  holes_played: number | null
  // Campos de isIndexEligible (la tendencia usa solo las rondas que cuentan para el índice).
  // Opcionales: fixtures previos.
  slope_rating?: number | null
  course_rating?: number | null
  excluded_from_handicap?: boolean | null
  /** `metadata.ronda_libre_jugador_id`: la tarjeta en vivo de la que salió esta fila (vínculo exacto). */
  rondaLibreJugadorId?: string | null
  // v6 Última Ronda Express: alimentan UltimaRondaHero.tsx (activity bar).
  // Opcionales para no romper fixtures existentes de mejor-del-mes/stats/tendencia.
  scores?: number[] | null
  parPerHole?: number[] | null
}

export type ComunidadMensaje = {
  texto: string
  href: string
} | null
