// Solo `config` (que no importa nada del motor): sin ciclo core ↔ formats.
import { NOMBRE_FORMATO_PERSONALIZADO, esFormatoPersonalizado } from '../formats/personalizado/config'
import { NOMBRE_FORMATO_SKINS, esFormatoSkins } from '../formats/skins/clave'

/**
 * Reglas universales de golf — types y utilidades base.
 * Fuente de verdad para ModoJuego, FormatoJuego, labels y formateo.
 */

/** Lente de scoring: cómo se calculan los puntos */
/** Modos de scoring: gross (sin handicap) o neto (con handicap). Fuente única de la lista. */
export const MODOS_JUEGO = ['gross', 'neto'] as const
/** Modo de scoring: gross (sin handicap) o neto (con handicap) */
export type ModoJuego = (typeof MODOS_JUEGO)[number]

/**
 * FUENTE ÚNICA de "¿cuántos golpes de ventaja reparte la modalidad?".
 *
 * El course handicap es un atributo del jugador (se sigue necesitando en gross,
 * p.ej. para el tope WHS de doble bogey neto del historial). Lo que cambia con el
 * modo es cuánto de ese handicap ENTRA EN JUEGO: en gross, nada. Stableford gross
 * puntúa contra el par sin golpes recibidos (R&A Regla 21.1); match play gross ya
 * lo hacía así (`calcularMatchPlay`, modo='gross').
 *
 * Sólo 'neto' reparte golpes. null/undefined = gross, igual que el resto de la app
 * (scorers y GwiPanel normalizan `modo_juego ?? 'gross'`; la columna tiene default
 * 'gross' y en prod hay 0 filas con NULL al 04-oct-2026).
 *
 * Bug de campo 04-oct-2026 (torneo Los Leones): la ronda libre Stableford Gross
 * calculaba los puntos con el handicap de cada jugador → salían en neto.
 */
export function handicapQueJuega(modo: ModoJuego | string | null | undefined, courseHandicap: number): number {
  return modo === 'neto' ? courseHandicap : 0
}

/** `modo_juego` normalizado con la misma regla: sólo 'neto' es neto; null/otro = gross. */
export function modoDeJuego(modo: ModoJuego | string | null | undefined): ModoJuego {
  return modo === 'neto' ? 'neto' : 'gross'
}

/**
 * Estructura de competencia: cómo se organiza el juego.
 * Eje ortogonal a ModoJuego — cada FormatoJuego puede combinarse
 * con distintos ModoJuego según las reglas.
 */
export type FormatoJuego =
  | 'stroke_play'   // Individual: menor total de golpes
  | 'stableford'    // Individual: mayor total de puntos Stableford
  | 'match_play'    // Head-to-head: hoyo a hoyo
  | 'best_ball'     // Equipo: mejor bola individual por hoyo
  | 'scramble'      // Equipo: mejor tiro, todos juegan desde ahí
  | 'foursome'      // Equipo: tiros alternados, una bola por equipo

export type FormatCategory = 'individual' | 'head_to_head' | 'team'

/** Metadata de cada formato para validación y UI */
export const FORMAT_META: Record<FormatoJuego, {
  category: FormatCategory
  label: string
  description: string
  requiereEquipos: boolean
  jugadoresPorEquipo: { min: number; max: number } | null
  modosPermitidos: ModoJuego[]
}> = {
  stroke_play: {
    category: 'individual',
    label: 'Stroke Play',
    description: 'Gana el jugador con menos golpes totales',
    requiereEquipos: false,
    jugadoresPorEquipo: null,
    modosPermitidos: ['gross', 'neto'],
  },
  stableford: {
    category: 'individual',
    label: 'Stableford',
    description: 'Gana el jugador con más puntos Stableford',
    requiereEquipos: false,
    jugadoresPorEquipo: null,
    // Stableford se juega gross y neto. Neto es más común en Chile pero
    // gross es válido y no depende de stroke index.
    modosPermitidos: ['gross', 'neto'],
  },
  match_play: {
    category: 'head_to_head',
    label: 'Match Play',
    description: 'Gana quien gane más hoyos',
    requiereEquipos: false,
    jugadoresPorEquipo: null,
    // Match Play se juega gross y neto. Neto es más común en Chile pero
    // gross es válido y no depende de stroke index.
    modosPermitidos: ['gross', 'neto'],
  },
  best_ball: {
    category: 'team',
    label: 'Best Ball',
    description: 'Equipo: cuenta el mejor score individual por hoyo',
    requiereEquipos: true,
    jugadoresPorEquipo: { min: 2, max: 4 },
    modosPermitidos: ['gross', 'neto'],
  },
  scramble: {
    category: 'team',
    label: 'Scramble',
    description: 'Equipo: todos tiran, eligen el mejor y juegan desde ahí',
    requiereEquipos: true,
    jugadoresPorEquipo: { min: 2, max: 4 },
    modosPermitidos: ['gross', 'neto'],
  },
  foursome: {
    category: 'team',
    label: 'Foursome',
    description: 'Equipo de 2: tiros alternados, una bola',
    requiereEquipos: true,
    jugadoresPorEquipo: { min: 2, max: 2 },
    modosPermitidos: ['gross', 'neto'],
  },
}

/** Nombre del modo para mostrar ("Neto" / "Gross"). */
export function nombreDelModo(modo: ModoJuego): string {
  return modo === 'neto' ? 'Neto' : 'Gross'
}

/**
 * El modo que se nombra junto a un formato de torneo (cabecera del torneo, tarjeta del evento y `formatLabel`), o
 * null si no se dice. Match Play se juega gross (libre) o neto (Pro): el neto se dice, el gross queda como «Match
 * Play», igual que `etiquetaDeModalidad`. Antes ambos decían «Match Play» y el Ryder neto del LB Open no se
 * distinguía (02-dic). Stableford SÍ lleva el modo acá: en la cabecera, «Stableford Gross» y «Stableford Neto» no
 * pueden verse iguales (incidente Los Leones, 04-oct); el que lo omite es `formatLabel`, por su cuenta. Timba y
 * Skins tampoco pasan por acá en `formatLabel` (su gross no se dice); en la cabecera siguen diciendo «Gross».
 */
export function sufijoDeModalidad(formato: string, modo?: ModoJuego | string | null): string | null {
  if (formato === 'match_play') return modo === 'neto' ? nombreDelModo('neto') : null
  return modo === 'neto' || modo === 'gross' ? nombreDelModo(modo) : null
}

/**
 * Display label de un formato de juego (con modo opcional).
 * Ej: formatLabel('stroke_play', 'neto') → 'Stroke Play Neto'
 * Usado en share cards, en-vivo y headers de torneo para que el espectador
 * sepa exactamente qué modalidad se está jugando.
 */
export function formatLabel(formato: FormatoJuego | string, modo?: ModoJuego | string | null): string {
  // Timba libre no es un formato de FORMAT_META: sin esto caía en "Stroke Play" en encabezados y tarjetas.
  if (esFormatoPersonalizado(formato)) return modo === 'neto' ? `${NOMBRE_FORMATO_PERSONALIZADO} ${nombreDelModo(modo)}` : NOMBRE_FORMATO_PERSONALIZADO
  // Skins tampoco: el scorer y la ronda decían «Stroke Play» (capturas del PR #888).
  if (esFormatoSkins(formato)) return modo === 'neto' ? `${NOMBRE_FORMATO_SKINS} ${nombreDelModo(modo)}` : NOMBRE_FORMATO_SKINS
  const meta = FORMAT_META[formato as FormatoJuego]
  const base = meta?.label ?? 'Stroke Play'
  // Stableford no lleva sufijo en esta etiqueta, ni en gross ni en neto (pendiente: igualarlo a match play).
  if (formato === 'stableford') return base
  const sufijo = sufijoDeModalidad(formato, modo)
  return sufijo ? `${base} ${sufijo}` : base
}

/**
 * El formato que se nombra junto a una ronda del historial (el chip de la tarjeta, la nota bajo el gross en la lista de Mi Golf):
 * `formatLabel`, salvo stroke play o sin formato, que es lo de siempre y no se dice (null).
 */
export function formatoQueSeNombra(formato: string | null | undefined, modo?: string | null): string | null {
  return formato && formato !== 'stroke_play' ? formatLabel(formato, modo) : null
}

/** Label textual de un resultado vs par */
export function labelResultado(overUnder: number): string {
  if (overUnder <= -3) return 'albatros'
  if (overUnder === -2) return 'eagle'
  if (overUnder === -1) return 'birdie'
  if (overUnder === 0)  return 'par'
  if (overUnder === 1)  return 'bogey'
  if (overUnder === 2)  return 'doble'
  return 'triple+'
}

/** Formatear over/under: 0 → "E", +3 → "+3", -2 → "-2" */
export function formatOverUnder(n: number): string {
  if (n === 0) return 'E'
  return n > 0 ? `+${n}` : String(n)
}
