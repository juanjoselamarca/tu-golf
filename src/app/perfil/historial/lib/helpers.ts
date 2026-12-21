/**
 * Helpers puros para /perfil/historial.
 *
 * Refactor 'el que toca, ordena' — extraído del page.tsx monolítico.
 * Sin side-effects, fáciles de testear unit.
 */

import { MONTHS } from './constants'
import type { HistoricalRound } from './types'
import { esFormatoPersonalizado } from '@/golf/formats/personalizado'
import { contarResultadosDeTarjeta, type ConteoDeTarjeta } from '@/golf/stats/conteo-de-tarjeta'
import { parsPorPosicion } from '@/golf/coach/hole-pars'
import { numerosDeLasPosiciones, tieneGolpes } from '@/golf/core/hoyos-jugados'

export interface ComputedStats {
  total:       number
  /** Par de los hoyos jugados (con score); null si falta el par de alguno (nunca se supone par 4). */
  parJugado:   number | null
  /** Gross − par de los hoyos jugados; null si falta el par de alguno (nunca se supone par 4). */
  overUnder:   number | null
  /** Conteo eagles…doble+ (fuente única `contarResultadosDeTarjeta`); null sin pares. */
  conteo:      ConteoDeTarjeta | null
  front9:      number
  back9:       number | null
  filledHoles: number
  holePars:    number[] | null
}

/**
 * Calcula stats hoyo-a-hoyo de una ronda (gross). Devuelve null si no hay scores.
 * Sin pares no hay vs par ni conteo: antes se suponía par 4 en todos los hoyos y el
 * formulario mostraba "+X par" y birdies inventados.
 */
export function computeStats(scores: readonly (number | null)[] | null | undefined, holePars?: number[] | null): ComputedStats | null {
  if (!Array.isArray(scores)) return null
  const filled = scores.filter((s): s is number => s != null)
  if (filled.length === 0) return null
  const total = filled.reduce((a, b) => a + b, 0)
  const pares = holePars ?? null
  // Par de los hoyos jugados, alineado por posición; un hoyo jugado sin par lo anula.
  let par: number | null = pares ? 0 : null
  for (let i = 0; i < scores.length && par != null; i++) {
    if (scores[i] == null) continue
    const holePar = pares?.[i]
    par = typeof holePar === 'number' ? par + holePar : null
  }
  const overUnder = par != null ? total - par : null
  const conteo = pares ? contarResultadosDeTarjeta(scores, pares) : null
  const front9 = filled.slice(0, 9).reduce((a, b) => a + b, 0)
  const back9  = filled.length > 9 ? filled.slice(9).reduce((a, b) => a + b, 0) : null
  return { total, parJugado: par, overUnder, conteo, front9, back9, filledHoles: filled.length, holePars: pares }
}

/** Tarjeta expandida de una ronda del historial, lista para `<Scorecard>` y `<HoleBar>`. */
export interface TarjetaDelHistorial {
  /** Hoyos con su número REAL (una de 9 desde el 10 es 10..18) y el par, o null si no se sabe. */
  hoyos: Array<{ numero: number; par: number | null; stroke_index: number }>
  /** Golpes por número real de hoyo; sólo hoyos jugados (golpes ≥ 1). */
  golpes: Record<string, number>
  /** Par de cada posición (índice = `scores[i]`), para la barra de la fila. */
  paresPorPosicion: (number | null)[]
}

/**
 * Arma la tarjeta expandida con la fuente única del par por posición (`parsPorPosicion`):
 * la tarjeta manda, el catálogo (por número real de hoyo) rellena y un hoyo sin par queda
 * sin par — sin símbolo de birdie/bogey ni vs par, sólo el golpe. Antes suponía par 4.
 */
export function tarjetaDelHistorial(
  r: Pick<HistoricalRound, 'scores' | 'holes_played' | 'par_per_hole' | 'metadata'>,
  catalogoPorNumero: Readonly<Record<number, number>> | null | undefined,
): TarjetaDelHistorial {
  const total = r.holes_played ?? 18
  const hoyosReales = r.metadata?.hoyos ?? null
  const numeros = numerosDeLasPosiciones(total, hoyosReales)
  const paresPorPosicion = parsPorPosicion(r.par_per_hole, catalogoPorNumero, hoyosReales, total)
  const golpes: Record<string, number> = {}
  numeros.forEach((numero, i) => {
    const s = r.scores?.[i]
    if (tieneGolpes(s)) golpes[String(numero)] = s
  })
  return {
    hoyos: numeros.map((numero, i) => ({ numero, par: paresPorPosicion[i], stroke_index: numero })),
    golpes,
    paresPorPosicion,
  }
}

/** Formatea over/under par: +3, E, -2. */
export function formatOv(n: number): string {
  return n > 0 ? `+${n}` : n === 0 ? 'E' : String(n)
}

/** Mensaje de tAIger+ según cantidad de rondas históricas. */
export function taigerMessage(count: number): string {
  if (count === 0) return 'tAIger+ está listo para analizar tu juego'
  if (count < 5)   return 'tAIger+ está aprendiendo tu juego'
  if (count < 10)  return 'Análisis parcial disponible'
  if (count < 20)  return 'tAIger+ detecta tus patrones'
  if (count < 50)  return 'perfil sólido — análisis profundo activo'
  return 'análisis completo'
}

/** "21 mar. 2026" — fecha corta es-CL. */
export function formatDateShort(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00')
  return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** "Marzo 2026" desde "2026-03-21". */
export function getMonthLabel(dateStr: string): string {
  const [year, monthStr] = dateStr.split('-')
  const idx = parseInt(monthStr, 10) - 1
  return `${MONTHS[idx]} ${year}`
}

/** Clave única YYYY-MM para agrupar por mes. */
export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7)
}

/** Agrupa rondas por mes (YYYY-MM), ordenado descendente. */
export function groupByMonth(rounds: HistoricalRound[]): Array<{ key: string; label: string; rounds: HistoricalRound[] }> {
  const map = new Map<string, HistoricalRound[]>()
  for (const r of rounds) {
    const key = getMonthKey(r.played_at)
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(r)
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, rounds]) => ({ key, label: getMonthLabel(rounds[0].played_at), rounds }))
}

/**
 * Color para el score total según vsPar.
 * Convención: bajo par = verde, par = dorado, sobre par = gris (NUNCA rojo —
 * rojo es lectura emocional negativa y rompe el design system premium).
 */
export function scoreColor(vsPar: number | null): string {
  if (vsPar == null) return 'var(--text-3)'
  if (vsPar < 0)     return 'var(--birdie)'
  if (vsPar === 0)   return 'var(--brand-on-bg)'
  return 'var(--text-2)'
}


/**
 * ¿La tarjeta del historial lleva el chip "NETO"? Solo cuando el formato es una modalidad de golpes jugada en neto.
 * En Stableford y match play el chip sobra: el label del formato ya dice el modo (`formatLabel`). En una Timba libre el neto era el del juego de puntos:
 * la tarjeta guardada son los golpes del jugador, y el chip la haría pasar por un neto que no es.
 */
export function llevaChipNeto(formato: string | null | undefined, modo: string | null | undefined): boolean {
  return modo === 'neto' && formato !== 'stableford' && formato !== 'match_play' && !esFormatoPersonalizado(formato)
}
