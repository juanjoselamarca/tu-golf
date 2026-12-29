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
import { COPY_POR_EQUIPOS, esCopaPorEquipos } from '@/golf/torneo/copa-por-equipos'
import { sonPuntosOficiales } from '@/golf/core/stableford-score'
import { LLAVES_DE_MATCH_PLAY_VISIBLES, modoDeMatchPlayEfectivo, type ModoDeMatchPlay } from '@/lib/draft/modos-de-match-play'
import { FORMATOS_DEL_TORNEO } from './formatos'
import { hayErrorEn, SECTION_KEYS, seccionDeMasOpciones } from '../section-keys'

export interface OpcionDeVariante<V extends string> {
  value: V
  label: string
  /** Una línea bajo el nombre; ausente si el nombre ya lo dice todo. */
  descripcion?: string
}

export type VarianteMatchPlay = 'dos_equipos' | 'llaves' | 'todos_contra_todos' | 'uno_contra_uno'

/** El `bracket_mode` que escribe cada variante sin equipos. */
export const MODO_DE_LA_VARIANTE = {
  llaves: 'single_elimination',
  todos_contra_todos: 'round_robin',
  uno_contra_uno: 'one_vs_one',
} as const satisfies Record<Exclude<VarianteMatchPlay, 'dos_equipos'>, ModoDeMatchPlay>

const TODAS_LAS_VARIANTES_MATCH_PLAY: readonly OpcionDeVariante<VarianteMatchPlay>[] = [
  { value: 'dos_equipos', label: COPY_POR_EQUIPOS, descripcion: 'Tipo Ryder. Cada match suma un punto a su equipo' },
  { value: 'llaves', label: 'Llaves', descripcion: 'Eliminación directa: el que gana pasa' },
  { value: 'todos_contra_todos', label: 'Todos contra todos', descripcion: 'Gana el que suma más matches' },
  { value: 'uno_contra_uno', label: 'Uno contra uno', descripcion: 'Cada match se juega por su cuenta' },
]

/** Las llaves se apagan en un solo lugar: `LLAVES_DE_MATCH_PLAY_VISIBLES` (`modos-de-match-play.ts`). */
export const VARIANTES_MATCH_PLAY: readonly OpcionDeVariante<VarianteMatchPlay>[] = TODAS_LAS_VARIANTES_MATCH_PLAY
  .filter((v) => LLAVES_DE_MATCH_PLAY_VISIBLES || (v.value !== 'llaves' && v.value !== 'todos_contra_todos'))

export function varianteMatchPlay(config: Pick<TournamentConfig, 'format' | 'categories' | 'match_play_config'>): VarianteMatchPlay {
  if (esCopaPorEquipos(config.format, config.categories ?? [])) return 'dos_equipos'
  const modo = modoDeMatchPlayEfectivo(config.match_play_config?.bracket_mode)
  return modo === 'single_elimination' ? 'llaves' : modo === 'round_robin' ? 'todos_contra_todos' : 'uno_contra_uno'
}

export type PuntosStableford = 'oficiales' | 'propios'

/**
 * «Puntos por hoyo: Oficiales / Propios» del mockup. Encendido desde que la tabla llega al motor (19-dic): se publica
 * en `tournaments.stableford_points` y todo el puntaje del torneo sale de `tablaStablefordDelTorneo`.
 */
export const PUNTOS_STABLEFORD_VISIBLES = true

export const VARIANTES_STABLEFORD: readonly OpcionDeVariante<PuntosStableford>[] = [
  { value: 'oficiales', label: 'Oficiales', descripcion: 'Bogey 1 · Par 2 · Birdie 3 · Eagle 4' },
  { value: 'propios', label: 'Propios', descripcion: 'Defines cuánto vale cada resultado' },
]

export { sonPuntosOficiales }

/** La tabla en una línea, con los resultados de las opciones de arriba: «Oficiales» o «Propios · Bogey 0 · Par 2 · …». */
export function resumenDePuntos(tabla: StablefordConfig['points_table']): string {
  if (sonPuntosOficiales(tabla)) return 'Oficiales'
  return `Propios · Bogey ${tabla.bogey} · Par ${tabla.par} · Birdie ${tabla.birdie} · Eagle ${tabla.eagle}`
}

export type Juegan = 'individual' | 'por_categorias'

/** Los formatos con «Juegan: Individual / Por categorías» en el paso 3. */
export function formatoConJuegan(format: TournamentFormat | undefined): boolean {
  return format === 'stroke_play' || format === 'stableford'
}

/** Con una sola categoría (el «General» con que parte todo borrador) todos compiten juntos: es Individual. */
export function juegan(categorias: readonly CategoryConfig[] | undefined): Juegan {
  return (categorias?.length ?? 0) > 1 ? 'por_categorias' : 'individual'
}

/**
 * La línea de lo elegido bajo «Así lo verán los jugadores»: «Match Play · Dos equipos»,
 * «Stableford · Neto · puntos oficiales».
 */
export function lineaDeLoElegido(
  config: Pick<TournamentConfig, 'format' | 'modo' | 'categories' | 'stableford_config' | 'match_play_config'>,
  puntosPropios = PUNTOS_STABLEFORD_VISIBLES && !sonPuntosOficiales(config.stableford_config?.points_table),
): string {
  const format = config.format || 'stroke_play'
  const formato = FORMATOS_DEL_TORNEO.find((f) => f.value === format)?.label ?? format
  if (format === 'match_play') {
    return `${formato} · ${VARIANTES_MATCH_PLAY.find((v) => v.value === varianteMatchPlay(config))!.label}`
  }
  const partes = [formato, config.modo === 'neto' ? 'Neto' : 'Gross']
  if (format === 'stableford') partes.push(PUNTOS_STABLEFORD_VISIBLES && puntosPropios ? 'puntos propios' : 'puntos oficiales')
  if (formatoConJuegan(format) && juegan(config.categories) === 'por_categorias') partes.push('por categorías')
  return partes.join(' · ')
}

/**
 * ¿«Más opciones» muestra la tabla de puntos del Stableford? Con «Puntos por hoyo» encendido (`PUNTOS_STABLEFORD_VISIBLES`)
 * la tabla vive en el paso 3 bajo «Propios» y acá solo aparece si hay un error o un bloqueo en ella: es a donde lleva
 * el pie (si no, nombraría un campo escondido). Apagado, vuelve también cuando el borrador ya trae otra tabla.
 */
export function tablaStablefordVisible(
  pointsTable: StablefordConfig['points_table'] | null | undefined,
  errores: Parameters<typeof hayErrorEn>[0],
  bloqueos: ReadonlyArray<{ field?: string | null }>,
): boolean {
  return (!PUNTOS_STABLEFORD_VISIBLES && !sonPuntosOficiales(pointsTable))
    || hayErrorEn(errores, SECTION_KEYS.stableford)
    || bloqueos.some((b) => seccionDeMasOpciones(b.field) === 'mas-stableford')
}
