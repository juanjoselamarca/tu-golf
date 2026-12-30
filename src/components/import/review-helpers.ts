// Clasificación visual de cada tarjeta en el paso de revisión del import
// (nivel de confianza, etiqueta, borde). Funciones puras, sin React.
import type { ImportRoundData } from '@/lib/import-types'
import { tarjetaDelImport } from '@/golf/core/tarjeta-del-import'
import { esParDeHoyo } from '@/golf/core/holes'

export type CardStatus = 'accepted' | 'rejected'
export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'incomplete' | 'garmin'

// ── Validation helpers ──
export function isComplete(round: ImportRoundData): boolean {
  const holes = round.holes_played || 0
  if (holes !== 9 && holes !== 18) return false
  const filledHoles = Object.values(round.scores).filter(v => typeof v === 'number' && v > 0).length
  return filledHoles === holes
}

export function isGarminRound(round: ImportRoundData): boolean {
  return round.import_confidence === 1.0 || round.metadata?.import_source === 'garmin_zip'
}

export function getConfidenceLevel(round: ImportRoundData): ConfidenceLevel {
  if (isGarminRound(round)) return 'garmin'
  if (!isComplete(round)) return 'incomplete'
  const conf = round.import_confidence || 0
  const hasAmbiguous = (round.metadata?.ambiguous_holes?.length || 0) > 0
  if (conf >= 0.9 && !hasAmbiguous) return 'high'
  if (conf >= 0.7) return 'medium'
  return 'low'
}

export function getStatusLabel(level: ConfidenceLevel): { text: string; color: string; bg: string } {
  switch (level) {
    case 'garmin': return { text: 'Datos de Garmin', color: 'var(--status-live-fg)', bg: 'var(--status-live-bg)' }
    case 'high': return { text: 'Verificada', color: 'var(--brand-on-bg)', bg: 'var(--status-open-bg)' }
    case 'medium': return { text: 'Revisar', color: 'var(--status-open-fg)', bg: 'var(--status-open-bg)' }
    case 'low': return { text: 'Revisar', color: 'var(--status-open-fg)', bg: 'var(--status-open-bg)' }
    case 'incomplete': return { text: 'Incompleta', color: 'var(--status-closed-fg)', bg: 'var(--status-closed-bg)' }
  }
}

export function getCardBorder(level: ConfidenceLevel, status: CardStatus | undefined): string {
  if (status === 'rejected') return '1px solid var(--border)'
  return level === 'incomplete' ? '1px solid var(--error-border)' : '1px solid var(--border-md)'
}

/** Contadores de los chips del encabezado y del botón Importar. */
export interface ResumenDeRevision {
  aceptadas: number
  descartadas: number
  garmin: number
  listas: number
  porRevisar: number
  incompletas: number
}

export function resumenDeRevision(
  rounds: ImportRoundData[],
  decisions: Record<string, CardStatus>,
): ResumenDeRevision {
  const resumen: ResumenDeRevision = { aceptadas: 0, descartadas: 0, garmin: 0, listas: 0, porRevisar: 0, incompletas: 0 }
  for (const r of rounds) {
    const status = decisions[r.tempId]
    if (status === 'rejected') { resumen.descartadas++; continue }
    if (status === 'accepted') resumen.aceptadas++
    const level = getConfidenceLevel(r)
    if (level === 'garmin' && status === 'accepted') resumen.garmin++
    else if (level === 'high' && status === 'accepted') resumen.listas++
    else if (level === 'medium' || level === 'low') resumen.porRevisar++
    else if (level === 'incomplete') resumen.incompletas++
  }
  return resumen
}

/**
 * Golpes sobre el par de la ronda importada, o `null` si la ronda no trae el par
 * de TODOS sus hoyos (un par parcial daría un "+/-" inventado). El par se lee con
 * `tarjetaDelImport`, por el número real de cada hoyo (un back 9 suma el par del 10..18).
 * Decisión conservadora: sin los golpes de TODOS los hoyos jugados (`holes_played`) tampoco
 * hay +/-; un hoyo en blanco haría comparar un total parcial contra el par completo.
 */
export function vsParDeImportacion(round: ImportRoundData): number | null {
  if (!round.par_per_hole || round.total_gross == null) return null
  const tarjeta = tarjetaDelImport(round.scores, round.par_per_hole)
  const n = tarjeta.scores.length
  if (n === 0 || n !== round.holes_played || !tarjeta.parPerHole) return null
  let par = 0
  for (let pos = 1; pos <= n; pos++) {
    const p = tarjeta.parPerHole[String(pos)]
    if (!esParDeHoyo(p)) return null
    par += p
  }
  if (par <= 0) return null
  return round.total_gross - par
}
