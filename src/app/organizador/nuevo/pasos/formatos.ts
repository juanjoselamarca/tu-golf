// src/app/organizador/nuevo/pasos/formatos.ts
//
// Los formatos que ofrece «Nuevo torneo», en el orden y con la línea del diseño v4 (pantalla 3). Jerga de golf sin
// traducir. Las variantes de cada formato (PR 5) se cuelgan de acá por `value`.

import type { TournamentFormat } from '@/lib/draft/types'

export interface FormatoDelTorneo {
  value: TournamentFormat
  label: string
  descripcion: string
}

export const FORMATOS_DEL_TORNEO: readonly FormatoDelTorneo[] = [
  { value: 'stroke_play', label: 'Stroke Play', descripcion: 'Gana el que hace menos golpes' },
  { value: 'stableford', label: 'Stableford', descripcion: 'Puntos por hoyo; gana el que suma más' },
  { value: 'match_play', label: 'Match Play', descripcion: 'Hoyo a hoyo; gana el que gana más hoyos' },
  { value: 'best_ball', label: 'Best Ball', descripcion: 'En parejas; vale el mejor score del hoyo' },
  { value: 'scramble', label: 'Scramble', descripcion: 'En equipo; todos juegan desde la mejor bola' },
  { value: 'foursome', label: 'Foursome', descripcion: 'En parejas; una bola, golpes alternados' },
]
