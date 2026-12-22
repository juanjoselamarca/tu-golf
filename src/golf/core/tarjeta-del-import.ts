// src/golf/core/tarjeta-del-import.ts — Tarjeta posicional de un import (foto, CSV, Garmin, FIT).
// Pura: la usan el confirm del servidor (`src/lib/import/confirmar.ts`) y la revisión del
// cliente (`vsParDeImportacion`), así ambos leen el par por el número real de hoyo (#1059).
import { tieneGolpes } from '@/golf/core/hoyos-jugados'
import { numeroDeHoyoDeLaClave } from '@/golf/core/holes'

/**
 * Tarjeta de un import (foto, CSV, Garmin, FIT) en la forma posicional que guarda
 * `historical_rounds`: los golpes por hoyo vienen como `{ "<número real>": golpes }`
 * y `validarRonda` acepta cualquier juego de 9 o 18 números (un back 9 es 10..18).
 * Antes el confirm leía sólo las claves 1..N: un back 9 quedaba sin golpes y nueve
 * hoyos de las dos mitades se compactaban a posiciones 1..k sin decir cuáles eran
 * (ciego a `esScoreDe9Disperso`). Ahora:
 * - `scores`: los golpes en orden de número de hoyo;
 * - `hoyos`: el número real de cada posición (va a `metadata.hoyos`), o null si es
 *   1..N (la lectura posicional ya es la correcta y la fila queda como antes);
 * - `parPerHole`: posicional (`parDeLaTarjetaPorPosicion`).
 */
export function tarjetaDelImport(
  scoresPorHoyo: Readonly<Record<string, number | null | undefined>>,
  parPerHole: Readonly<Record<string, number>> | null | undefined,
): { scores: number[]; hoyos: number[] | null; parPerHole: Record<string, number> | null } {
  const jugados = Object.entries(scoresPorHoyo)
    .map(([k, s]) => ({ hoyo: Number(k), s }))
    .filter((c): c is { hoyo: number; s: number } =>
      Number.isInteger(c.hoyo) && c.hoyo >= 1 && tieneGolpes(c.s))
    .sort((a, b) => a.hoyo - b.hoyo)
  const numeros = jugados.map(c => c.hoyo)
  const esDesdeElUno = numeros.every((h, i) => h === i + 1)
  return {
    scores: jugados.map(c => c.s),
    hoyos: esDesdeElUno ? null : numeros,
    parPerHole: parPerHole == null ? null : esDesdeElUno ? { ...parPerHole } : parDeLaTarjetaPorPosicion(parPerHole, numeros),
  }
}

/**
 * Par por posición de una tarjeta que NO parte en el 1 (`numeros` = hoyos jugados, en orden).
 * Todos los imports entregan el par por número real de hoyo (foto, CSV, Garmin desde la DB):
 * - si cubre todos los hoyos jugados o tiene alguna clave > n (no puede ser posicional), se
 *   lee por número y se re-numeran los hoyos presentes; los que falten los rellena el catálogo;
 * - si no, el par es parcial y ambiguo: sólo se usa si la lectura por posición y la por
 *   número coinciden. Si no calzan no se adivina: null, y rellena el catálogo (#1059). Un par
 *   corrido (foto con un hoyo en blanco) es peor que ningún par.
 * null si no queda ningún par.
 */
function parDeLaTarjetaPorPosicion(
  parPerHole: Readonly<Record<string, number>>,
  numeros: readonly number[],
): Record<string, number> | null {
  const n = numeros.length
  const claves = Object.keys(parPerHole).map(numeroDeHoyoDeLaClave).filter((k): k is number => k != null)
  if (n === 0 || claves.length === 0) return null
  const porNumero = soloConPar(numeros.map(h => parPerHole[String(h)]))
  const porPosicion = soloConPar(numeros.map((_, i) => parPerHole[String(i + 1)]))
  const cubre = numeros.every(h => typeof parPerHole[String(h)] === 'number')
  if (cubre || claves.some(k => k > n)) return porNumero
  return mismoPar(porNumero, porPosicion) ? porNumero : null
}

function soloConPar(pares: ReadonlyArray<number | undefined>): Record<string, number> | null {
  const out = Object.fromEntries(pares.flatMap((p, i) => typeof p === 'number' ? [[String(i + 1), p] as const] : []))
  return Object.keys(out).length > 0 ? out : null
}

function mismoPar(a: Record<string, number> | null, b: Record<string, number> | null): boolean {
  const ka = Object.keys(a ?? {}), kb = Object.keys(b ?? {})
  return ka.length === kb.length && ka.every(k => a![k] === b?.[k])
}
