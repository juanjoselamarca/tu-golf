/**
 * src/lib/ronda/helpers.ts
 *
 * Helpers puros extraídos de las páginas monolíticas de ronda-libre:
 *   - src/app/ronda-libre/[codigo]/page.tsx
 *   - src/app/ronda-libre/[codigo]/score/page.tsx
 *
 * Zero behavior change: los cuerpos son verbatim desde los call sites.
 * No hay React hooks, ni async, ni Supabase aquí — sólo funciones puras
 * (la única excepción controlada es `haptic`, que tiene side effect via
 * navigator.vibrate — se mueve tal cual porque es trivial y self-contained).
 *
 * NO MODIFICAR sin verificar los dos call sites arriba.
 */

import { labelResultado } from '@/golf/core/rules'
import { calcularScoreRonda } from '@/golf/core/round-score'
import { strokesRecibidosEnHoyo } from '@/golf/core/scoring'
import { normalizeStrokeIndexMap } from '@/golf/core/stroke-index'
import { hoyosDeLaRonda, hoyosDesdeElUno } from '@/golf/core/hoyos-jugados'
import type { Jugador, TimelineEvent } from '@/types/ronda'

/* ── score/page.tsx helpers ──────────────────────────────────────────── */

/**
 * Columna de yardas del tee, o null si la cancha no publica yardas para ese tee (dorado, amarillo…). Sin
 * respaldo a otro tee: mostrar las yardas de azul a quien juega desde dorado es información errónea (misma
 * regla que `getYardajeForTee`).
 */
export function getTeeYardageColumn(tee: string): string | null {
  const t = tee.toLowerCase()
  // Aliases defensivos: 'campeonato', 'black', 'negro' siguen aceptados para
  // datos externos (mScorecard, golfcourseapi, snapshots viejos no migrados).
  if (t === 'negras' || t === 'black' || t === 'campeonato' || t === 'negro') return 'yardaje_negras'
  if (t === 'blue' || t === 'azul') return 'yardaje_azul'
  if (t === 'white' || t === 'blanco') return 'yardaje_blanco'
  if (t === 'red' || t === 'rojo') return 'yardaje_rojo'
  return null
}

/**
 * Orden de hoyos jugados. Alias histórico de `hoyosDeLaRonda`
 * (`@/golf/core/hoyos-jugados`), que es la fuente única y documenta el wrap.
 */
export function generarOrdenHoyos(hoyoInicio: number, totalHoles: number, courseHoles = 18): number[] {
  return hoyosDeLaRonda(hoyoInicio, totalHoles, courseHoles)
}

export function haptic(p: number | number[]) {
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(p)
}

/** El nombre sale de `labelResultado`, la fuente única: escrito acá de nuevo, un −3 decía «Eagle». */
export function getChipLabel(gross: number, par: number): string {
  const d = gross - par
  if (d === 0) return 'Par'
  if (d > 2) return `+${d}`
  const nombre = labelResultado(d)
  return `${nombre[0].toUpperCase()}${nombre.slice(1)}  ${d < 0 ? '−' : '+'}${Math.abs(d)}`
}

/* ── [codigo]/page.tsx helpers ───────────────────────────────────────── */

export function getVsPar(
  scores: Record<string, number>,
  holes: number,
  parMap: Record<number, number>,
  hoyos?: readonly number[],
): number {
  // Delegado al helper centralizado (fuente única de verdad)
  return calcularScoreRonda({ scores, roundHoles: holes, parMap, hoyos }).vsPar
}

/** Calcula vs par NETO aplicando strokes del course handicap por stroke index */
export function getVsParNeto(
  scores: Record<string, number>,
  holes: number,
  parMap: Record<number, number>,
  siMap: Record<number, number>,
  courseHandicap: number,
  hoyos?: readonly number[],
): number {
  // Defensa en profundidad: normaliza el SI a permutación 1..holes para alocar
  // golpes (Σ == course handicap aunque el SI de catálogo sea 18h-impar en 9h).
  // Idempotente si el caller ya normalizó (ej. buildLeaderboard pasa siMapNorm).
  const siMapNorm = normalizeStrokeIndexMap(siMap, holes, hoyos)
  let total = 0
  for (const h of hoyos ?? hoyosDesdeElUno(holes)) {
    const s = scores[String(h)] ?? scores[h]
    if (!(s > 0)) continue
    const si = siMapNorm[h] ?? siMap[h] ?? h
    const strokes = strokesRecibidosEnHoyo(courseHandicap, si, holes)
    const neto = s - strokes
    total += neto - (parMap[h] ?? 4)
  }
  return total
}

export function getHolesPlayed(scores: Record<string, number>, holes: number, hoyos?: readonly number[]): number {
  // El mismo conteo que suma los golpes: un 0 no es un hoyo jugado en ninguno de los dos.
  return calcularScoreRonda({ scores, roundHoles: holes, parMap: {}, hoyos }).holesPlayed
}

export function buildTimelineEvents(
  jugadores: Jugador[],
  holes: number,
  parMap: Record<number, number>,
): TimelineEvent[] {
  return jugadores
    .map((jugador) => {
      for (let h = holes; h >= 1; h--) {
        const score = jugador.scores[String(h)] ?? jugador.scores[h]
        if (score != null) {
          const par = parMap[h] ?? 4
          return { jugador: jugador.nombre, hole: h, score, diff: score - par }
        }
      }
      return null
    })
    .filter((event): event is TimelineEvent => event !== null)
    .sort((a, b) => b.hole - a.hole)
    .slice(0, 4)
}
