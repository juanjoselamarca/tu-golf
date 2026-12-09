// src/lib/mi-golf/types.ts

// Tipos de golf: viven en src/golf/stats (fuente única); aquí solo se re-exportan para las vistas.
export type { Nivel, NivelNombre } from '@/golf/stats/categoria'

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
