// src/app/organizador/nuevo/pasos/variantes.ts
//
// Las variantes de cada formato en el paso 3 «Cómo se juega» (diseño v4, mockup ver-ejemplo). Lógica pura. Solo las
// que el torneo real juega:
// - Match Play: «Dos equipos» (copa: las dos categorías son los equipos, `esCopaPorEquipos`) o «Uno contra uno»
//   (matches sueltos). «Llaves» y «Todos contra todos» del mockup NO van: `bracket_mode` no se guarda en el torneo y
//   nadie avanza de ronda ni hay tabla de todos contra todos; el en vivo los mostraría como matches sueltos.
// - Stableford, «Puntos por hoyo»: Oficiales (R&A, `TABLA_STABLEFORD_OFICIAL`) o Propios (la tabla editable de antes).
// - Stroke Play y Stableford, «Juegan»: Individual o Por categorías («Dos equipos» solo existe en Match Play).

import type { CategoryConfig, StablefordConfig, TournamentConfig, TournamentFormat } from '@/lib/draft/types'
import { esCopaPorEquipos } from '@/golf/torneo/copa-por-equipos'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import { FORMATOS_DEL_TORNEO } from './formatos'

export interface OpcionDeVariante<V extends string> {
  value: V
  label: string
  descripcion: string
}

export type VarianteMatchPlay = 'dos_equipos' | 'uno_contra_uno'

export const VARIANTES_MATCH_PLAY: readonly OpcionDeVariante<VarianteMatchPlay>[] = [
  { value: 'dos_equipos', label: 'Dos equipos', descripcion: 'Tipo Ryder. Cada match suma un punto a su equipo' },
  { value: 'uno_contra_uno', label: 'Uno contra uno', descripcion: 'Cada match se juega por su cuenta' },
]

export function varianteMatchPlay(config: Pick<TournamentConfig, 'format' | 'categories'>): VarianteMatchPlay {
  return esCopaPorEquipos(config.format, config.categories ?? []) ? 'dos_equipos' : 'uno_contra_uno'
}

export type PuntosStableford = 'oficiales' | 'propios'

export const VARIANTES_STABLEFORD: readonly OpcionDeVariante<PuntosStableford>[] = [
  { value: 'oficiales', label: 'Oficiales', descripcion: 'Bogey 1 · Par 2 · Birdie 3 · Eagle 4' },
  { value: 'propios', label: 'Propios', descripcion: 'Defines cuánto vale cada resultado' },
]

/** ¿La tabla del borrador es la oficial? Sin tabla, sí (el motor puntúa con la oficial). */
export function sonPuntosOficiales(tabla: StablefordConfig['points_table'] | undefined | null): boolean {
  if (!tabla) return true
  return (Object.keys(TABLA_STABLEFORD_OFICIAL) as Array<keyof typeof TABLA_STABLEFORD_OFICIAL>)
    .every((k) => tabla[k] === TABLA_STABLEFORD_OFICIAL[k])
}

export type Juegan = 'individual' | 'por_categorias'

/** Los formatos con «Juegan: Individual / Por categorías» en el paso 3. */
export function formatoConJuegan(format: TournamentFormat | undefined): boolean {
  return format === 'stroke_play' || format === 'stableford'
}

export function juegan(categorias: readonly CategoryConfig[] | undefined): Juegan {
  return (categorias?.length ?? 0) > 0 ? 'por_categorias' : 'individual'
}

/**
 * La línea de lo elegido bajo «Así lo verán los jugadores»: «Match Play · Dos equipos»,
 * «Stableford · Neto · puntos oficiales».
 */
export function lineaDeLoElegido(
  config: Pick<TournamentConfig, 'format' | 'modo' | 'categories' | 'stableford_config'>,
  puntosPropios = !sonPuntosOficiales(config.stableford_config?.points_table),
): string {
  const format = config.format || 'stroke_play'
  const formato = FORMATOS_DEL_TORNEO.find((f) => f.value === format)?.label ?? format
  if (format === 'match_play') {
    return `${formato} · ${VARIANTES_MATCH_PLAY.find((v) => v.value === varianteMatchPlay(config))!.label}`
  }
  const partes = [formato, config.modo === 'neto' ? 'Neto' : 'Gross']
  if (format === 'stableford') partes.push(puntosPropios ? 'puntos propios' : 'puntos oficiales')
  if (formatoConJuegan(format) && juegan(config.categories) === 'por_categorias') partes.push('por categorías')
  return partes.join(' · ')
}
