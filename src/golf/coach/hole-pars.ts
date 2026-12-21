// src/golf/coach/hole-pars.ts
// Resolución de pares por hoyo de una ronda. Fuente de verdad para el vs-par que
// el coach usa al identificar patrones (auditoría 2026-06-27, H-05/H-06).
//
// PRINCIPIO: el `par_per_hole` de la ronda viene del scorecard que el jugador
// importó (Garmin) = lo que REALMENTE jugó. El catálogo (`course_holes`) es una
// fuente aparte y hoy está sucio (canchas Damas/Varones duplicadas y mal
// etiquetadas). Para el vs-par del jugador, su propia tarjeta manda. Por eso
// preferimos `par_per_hole` y caemos al catálogo solo por los hoyos que falten.

import { parPlayedFromRound } from '@/golf/core/compare'
import { hoyosConGolpes, numerosDeLasPosiciones } from '@/golf/core/hoyos-jugados'
import { hoyosDeUnaVuelta, vueltasDeLaRonda, parDeVariasVueltas } from '@/golf/courses/vueltas'
import { esParDeHoyo, numeroDeHoyoDeLaClave, type ParPerHoleInput } from '@/golf/core/holes'

/** Normaliza `par_per_hole` (array [n,…] con índice 0 = hoyo 1, u objeto
 *  {"1":n,…}) a un Record<numeroDeHoyo, par>. Ignora valores no-numéricos o <=0. */
export function normalizeParPerHole(p: unknown): Record<number, number> {
  const out: Record<number, number> = {}
  if (Array.isArray(p)) {
    p.forEach((v, i) => {
      if (typeof v === 'number' && v > 0) out[i + 1] = v
    })
  } else if (p && typeof p === 'object') {
    for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
      const n = numeroDeHoyoDeLaClave(k)
      if (n != null && typeof v === 'number' && v > 0) out[n] = v
    }
  }
  return out
}

/** Pares por hoyo de una ronda, combinando ambas fuentes con prioridad a la ronda.
 *  Devuelve null si no hay pares por ninguna fuente. */
export function resolveRoundPars(
  parPerHole: unknown,
  catalogPars: Record<number, number> | null,
): Record<number, number> | null {
  const own = normalizeParPerHole(parPerHole)
  const hasOwn = Object.keys(own).length > 0
  const hasCatalog = !!catalogPars && Object.keys(catalogPars).length > 0
  if (!hasOwn && !hasCatalog) return null
  // El catálogo rellena los huecos; el par_per_hole de la ronda pisa al catálogo.
  return { ...(catalogPars ?? {}), ...own }
}

/**
 * Misma resolución que resolveRoundPars pero devuelve un ARRAY 0-indexed (hoyo 1 =
 * índice 0) de largo `maxHoles`, con `null` en los hoyos sin par por ninguna fuente
 * (NO inventa par-4). Forma de array que consume el detector de patrones (patterns.ts).
 * `catalogPars` se pasa como array 0-indexed (forma de course_holes). Pendiente migrar
 * a esta fuente única el índice mental, el análisis y core/compare (deuda anotada).
 */
export function resolveRoundParsArray(
  parPerHole: unknown,
  catalogPars: Array<number | null | undefined> | null,
  maxHoles = 18,
): (number | null)[] {
  const catalogRecord: Record<number, number> = {}
  if (Array.isArray(catalogPars)) {
    catalogPars.forEach((p, i) => {
      if (typeof p === 'number' && p > 0) catalogRecord[i + 1] = p
    })
  }
  const merged = resolveRoundPars(parPerHole, catalogRecord)
  const out: (number | null)[] = []
  for (let h = 1; h <= maxHoles; h++) out.push(merged?.[h] ?? null)
  return out
}

/**
 * FUENTE ÚNICA del par de cada POSICIÓN de una tarjeta guardada (índice i = `scores[i]`),
 * con `null` donde no se sabe: nunca supone par 4. Cadena por hoyo:
 *   1) `par_per_hole` de la tarjeta (posicional, convención de `historical_rounds`). Si es
 *      una tarjeta de 9 que no parte en el 1 (`hoyos`, p. ej. [10..18]) y su par trae más
 *      claves que hoyos tiene la tarjeta, ese par está por NÚMERO REAL de hoyo (18 claves
 *      de la cancha) y se lee por número, no por posición.
 *   2) catálogo `course_holes` por número real de hoyo (`hoyos` traduce posición → número).
 * Sólo cuentan pares de golf real (`esParDeHoyo`, 3..6).
 */
export function parsPorPosicion(
  parPerHole: unknown,
  catalogoPorNumero: Readonly<Record<number, number>> | null | undefined,
  hoyos: readonly number[] | null | undefined,
  n: number,
): (number | null)[] {
  const numeros = numerosDeLasPosiciones(n, hoyos)
  const propio = normalizeParPerHole(parPerHole)
  const noParteEnElUno = numeros.some((h, i) => h !== i + 1)
  const propioPorNumero = noParteEnElUno && Object.keys(propio).length > n
  return numeros.map((numero, i) => {
    const deLaTarjeta = propio[propioPorNumero ? numero : i + 1]
    if (esParDeHoyo(deLaTarjeta)) return deLaTarjeta
    const delCatalogo = catalogoPorNumero?.[numero]
    return esParDeHoyo(delCatalogo) ? delCatalogo : null
  })
}

/**
 * Layout de par estándar (par 72: P4/P3/P5 típico), 0-indexed (hoyo 1 = índice 0).
 * Es la ÚNICA copia canónica de este fallback — antes estaba duplicada byte-a-byte
 * en analysis.ts, mental-index.ts, patterns.ts y metrics/helpers.ts.
 *
 * OJO: es un fallback que MIENTE en canchas par 70/71 (Los Leones, Sport Francés,
 * Prince of Wales). Solo debe usarse cuando NO hay par real por ninguna fuente y el
 * consumidor NECESITA un número. Para la ruta honesta (que devuelve null donde no
 * sabe) usar resolveRoundParsArray.
 */
export const STANDARD_PARS = [4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5]

/**
 * Par de un hoyo (índice 0): el real de `holePars` si existe, sino el estándar.
 * Fuente única del patrón `round.hole_pars?.[i] ?? STANDARD_PARS[i]` que vivía
 * idéntico e inline en mental-index.ts y patterns.ts.
 */
export function parForHoleWithFallback(
  holePars: ReadonlyArray<number | null | undefined> | null | undefined,
  i: number,
): number {
  return holePars?.[i] ?? STANDARD_PARS[i]
}

/** Lo que el coach sabe de una ronda para su par jugado. */
export interface RondaParaParJugado {
  /** Golpes POSICIONALES (convención de historical_rounds). */
  scores: ReadonlyArray<number | null>
  par_per_hole?: ParPerHoleInput
  /** Número real de cada posición (`metadata.hoyos`): una ronda de 9 desde el 10 trae [10..18]. */
  hoyos?: readonly number[] | null
  /** Hoyos de la ronda (9 o 18). */
  hoyosDeLaRonda: number
}

/**
 * Par REAL de los hoyos jugados para el `over_under` del coach. undefined si no se sabe:
 * nunca supone par 4. Cadena:
 *   1) `par_per_hole` de la ronda (validado por `parPerHoleArray`), alineado por posición.
 *   2) catálogo `course_holes`, indexado por el NÚMERO REAL de cada hoyo jugado
 *      (`metadata.hoyos`); si a un hoyo jugado le falta el par, no hay par jugado.
 *   3) `courses.par_total`, solo si la ronda está completa, escalado a las vueltas de
 *      `vueltas.ts` (cancha de 9 jugada a 18 → dos vueltas). 9 hoyos en una cancha de 18:
 *      undefined (no se sabe qué nueve). Con una ronda parcial no se prorratea.
 */
export function parJugadoDeLaRonda(
  ronda: RondaParaParJugado,
  parsDelCatalogo: Record<number, number> | null,
  parTotalDelRecorrido: number | null,
): number | undefined {
  const desdeLaRonda = parPlayedFromRound([...ronda.scores], ronda.par_per_hole)
  if (desdeLaRonda != null) return desdeLaRonda

  const jugados = hoyosConGolpes(ronda.scores, ronda.hoyos)
  if (jugados.length === 0) return undefined

  if (parsDelCatalogo && Object.keys(parsDelCatalogo).length > 0) {
    let suma = 0
    let completo = true
    for (const h of jugados) {
      const par = parsDelCatalogo[h]
      if (typeof par !== 'number' || !Number.isFinite(par) || par <= 0) { completo = false; break }
      suma += par
    }
    if (completo) return suma
  }

  if (parTotalDelRecorrido != null && parTotalDelRecorrido > 0 && jugados.length === ronda.hoyosDeLaRonda) {
    // `par_total` es el par de UNA vuelta a la cancha (36 en una de 9), no el de la ronda:
    // las vueltas las decide `vueltas.ts`, no se re-derivan acá.
    const vuelta = hoyosDeUnaVuelta(parTotalDelRecorrido)
    if (vuelta === ronda.hoyosDeLaRonda) return parTotalDelRecorrido
    const vueltas = vueltasDeLaRonda(vuelta, ronda.hoyosDeLaRonda)
    if (vueltas > 1) return parDeVariasVueltas(parTotalDelRecorrido, vueltas)
    return undefined // 9 hoyos en una cancha de 18: no se sabe qué nueve; no se inventa
  }
  return undefined
}
