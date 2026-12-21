// src/golf/formats/team-handicap.ts
//
// Fuente única del handicap de equipo en bola compartida (Rules of
// Handicapping, Apéndice C; decisión de producto 23-oct-2026):
//   - Scramble: un % por posición, del jugador con menor handicap de cancha al
//     de mayor. 2 jugadores 35/15 y 4 jugadores 25/20/15/10: los de la tabla del
//     Apéndice C, que son asignaciones RECOMENDADAS (el comité fija la suya en las
//     condiciones de la competencia). 3 jugadores 30/20/10: NO está en esa tabla;
//     es la práctica habitual de clubes (la escalera entre la de 2 y la de 4) y el
//     producto la adopta como «oficial» (regla de Juanjo 18-dic-2026, trío).
//   - Foursome: 50 % de la suma de los dos handicaps de cancha.
// Se aplica sobre el handicap de cancha de cada jugador, SIN redondear, con un
// solo redondeo final (WHS 6.2a: redondear antes cambia el resultado). Aquí vive
// también el cálculo (`handicapDeEquipo`): lo usan el inicio de torneo, la
// ronda libre por equipos, el wizard y el validador.

import { redondearHandicapWHS } from '../core/stroke-index'
import { courseHandicapParaHoyos } from '../core/course-handicap'

export type TamanoEquipo = 2 | 3 | 4

/** Los dos handicaps de equipo que se guardan en `ronda_equipos`. */
export interface HandicapsDeEquipo {
  /**
   * `handicap_equipo`: el que se muestra. Escala de 18 hoyos, salvo en una copa de 9 hoyos del LB Open
   * (`hcpVisibleEnLosHoyosQueSeJuegan`, Juanjo 8-dic): ahí es el de los 9 que se juegan, igual a `juego`.
   */
  completo: number | null
  /**
   * `handicap_equipo_juego`: el que reparte golpes, en la escala de los hoyos
   * de la ronda. `null` en modo raw/legacy: el motor parte el completo como
   * siempre (`handicapDeEquipoParaHoyos`).
   */
  juego: number | null
}

/**
 * Handicap del equipo (scramble y foursome). Best ball NO lo usa: cada jugador
 * juega con su propio handicap de juego (`hcp_pct`).
 *
 * - `oficial`: la asignación oficial según formato y tamaño (abajo).
 * - `personalizado` scramble: un % por posición, del jugador con menor
 *   handicap al de mayor (`porcentajes.length` = jugadores del equipo).
 * - `personalizado` foursome: un % de la suma de los dos handicaps.
 *
 * Ausente = oficial. La forma vieja del JSONB se convierte al leer
 * (`@/lib/draft/team-config-legacy`).
 */
export type TeamHandicapConfig =
  | { modo: 'oficial' }
  | { modo: 'personalizado'; porcentajes: number[] }
  | { modo: 'personalizado'; porcentaje_suma: number }

export const SCRAMBLE_ASIGNACION_OFICIAL: Readonly<Record<TamanoEquipo, readonly number[]>> = {
  2: [35, 15],
  3: [30, 20, 10],
  4: [25, 20, 15, 10],
}

/**
 * ¿La asignación de scramble de este tamaño la publica el WHS (Reglas de Hándicap, Apéndice C)? Solo la de 2 (35/15)
 * y la de 4 (25/20/15/10). La de 3 (30/20/10) es la práctica habitual de clubes: la UI no puede llamarla «oficial».
 */
export function asignacionScramblePublicadaPorWhs(n: TamanoEquipo): boolean {
  return n === 2 || n === 4
}

export const FOURSOME_PCT_SUMA_OFICIAL = 50

/**
 * Un porcentaje de handicap de equipo válido: entero entre 0 y 100. Fuente
 * única para el schema, el validador, la lectura de la forma vieja y el wizard.
 */
export function esPorcentajeDeEquipo(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100
}

/**
 * Aviso (no bloquea) para un scramble personalizado cuyos % suman más de 100:
 * el equipo recibiría más golpes que el handicap completo de un jugador. Lo
 * muestran el wizard (bajo los %) y el validador (`team_handicap_pcts_sum`).
 * null si no corresponde o si algún % no es válido (eso ya es un error).
 */
export function avisoSumaScramble(porcentajes: readonly unknown[]): string | null {
  if (!porcentajes.every(esPorcentajeDeEquipo)) return null
  const suma = porcentajes.reduce((a, b) => a + b, 0)
  return suma > 100
    ? `Los porcentajes suman ${suma} %: el equipo recibe más golpes que el handicap completo de un jugador. ¿Es lo que quieres?`
    : null
}

/** Porcentajes oficiales de scramble para `n` jugadores; null si no hay asignación. */
export function asignacionOficialScramble(n: number): readonly number[] | null {
  return n === 2 || n === 3 || n === 4 ? SCRAMBLE_ASIGNACION_OFICIAL[n] : null
}

/**
 * Porcentajes de scramble para un equipo de `n` jugadores, del menor handicap
 * al mayor. Oficial (o sin config) → la asignación oficial; personalizado → los
 * % del organizador, solo si hay uno por jugador. null si no hay asignación
 * posible (tamaño sin tabla, % de otro largo o con la forma de foursome).
 */
export function porcentajesScramble(n: number, handicap?: TeamHandicapConfig | null): readonly number[] | null {
  if (!handicap || handicap.modo === 'oficial') return asignacionOficialScramble(n)
  if (!('porcentajes' in handicap)) return null
  const pcts = handicap.porcentajes
  return pcts.length === n && pcts.every(esPorcentajeDeEquipo) ? pcts : null
}

/**
 * ¿El hándicap de equipo se mueve con el de sus jugadores? No, si es un personalizado que suma 0 %: el equipo juega
 * con 0 haga lo que haga el índice. Lo necesita el hándicap del comité en 9 hoyos (`handicapsDeEquipoDelComite`),
 * que mide la dificultad del nueve con cuánto mueve un golpe de índice al equipo: sin pendiente no hay con qué.
 * Mira la misma llave que el cálculo de cada formato (`porcentajesScramble`, `handicapEquipoFoursome`): scramble los
 * `porcentajes`, foursome la `porcentaje_suma`. Oficial, ausente u otro formato: sí depende. Una configuración que el
 * cálculo no acepta la frena antes `handicapDeEquipoCalculable`.
 */
export function handicapDeEquipoDependeDeLosJugadores(
  formato: string | null | undefined,
  handicap: TeamHandicapConfig | null | undefined,
): boolean {
  if (!handicap || handicap.modo !== 'personalizado') return true
  if (formato === 'scramble') {
    return 'porcentajes' in handicap && Array.isArray(handicap.porcentajes) && handicap.porcentajes.some((p) => Number(p) > 0)
  }
  if (formato === 'foursome') return 'porcentaje_suma' in handicap && Number(handicap.porcentaje_suma) > 0
  return true
}

/** Redondeo WHS sin −0 (−0,5 → 0, no −0: se escribe en un smallint y se muestra). Único redondeo del equipo. */
export function redondearEquipo(valor: number): number {
  return redondearHandicapWHS(valor) + 0
}

function sonHandicapsValidos(ch: readonly number[]): boolean {
  return ch.length > 0 && ch.every((v) => typeof v === 'number' && Number.isFinite(v))
}

/**
 * Handicap de equipo de scramble. `chSinRedondear`: el handicap de cancha de
 * cada jugador SIN redondear, en cualquier orden (se ordena de menor a mayor;
 * un plus es el menor). Σ pct_i × ch_i / 100 (multiplicar antes de dividir) y un
 * solo redondeo WHS. null si no hay porcentajes para ese tamaño.
 *
 * Ej. oficial 2 jugadores, 9,51 y 11,39 → 35 % × 9,51 + 15 % × 11,39 = 5,04 → 5.
 */
export function handicapEquipoScramble(
  chSinRedondear: readonly number[],
  handicap?: TeamHandicapConfig | null,
): number | null {
  const v = handicapEquipoScrambleSinRedondear(chSinRedondear, handicap)
  return v == null ? null : redondearEquipo(v)
}

/** `handicapEquipoScramble` antes de su único redondeo (lo necesita la conversión del hándicap del comité). */
function handicapEquipoScrambleSinRedondear(
  chSinRedondear: readonly number[],
  handicap?: TeamHandicapConfig | null,
): number | null {
  if (!sonHandicapsValidos(chSinRedondear)) return null
  const pcts = porcentajesScramble(chSinRedondear.length, handicap)
  if (!pcts) return null
  const ordenados = [...chSinRedondear].sort((a, b) => a - b)
  return ordenados.reduce((acc, ch, i) => acc + pcts[i] * ch, 0) / 100
}

/**
 * Handicap de equipo de foursome: % de la suma de los dos handicaps de cancha
 * SIN redondear (oficial 50 %), un solo redondeo WHS. null si no son 2 jugadores
 * o si el personalizado no trae `porcentaje_suma`.
 *
 * Ej. oficial 9,51 + 11,39 = 20,91 → 50 % = 10,45 → 10.
 */
export function handicapEquipoFoursome(
  chSinRedondear: readonly number[],
  handicap?: TeamHandicapConfig | null,
): number | null {
  const v = handicapEquipoFoursomeSinRedondear(chSinRedondear, handicap)
  return v == null ? null : redondearEquipo(v)
}

/** `handicapEquipoFoursome` antes de su único redondeo. */
function handicapEquipoFoursomeSinRedondear(
  chSinRedondear: readonly number[],
  handicap?: TeamHandicapConfig | null,
): number | null {
  if (chSinRedondear.length !== 2 || !sonHandicapsValidos(chSinRedondear)) return null
  let pct: number = FOURSOME_PCT_SUMA_OFICIAL
  // Mismo predicado que scramble: solo `oficial` (o sin config) cae al 50 %;
  // cualquier otra cosa tiene que ser un personalizado de foursome válido.
  if (handicap && handicap.modo !== 'oficial') {
    if (handicap.modo !== 'personalizado' || !('porcentaje_suma' in handicap) || !esPorcentajeDeEquipo(handicap.porcentaje_suma)) return null
    pct = handicap.porcentaje_suma
  }
  return (pct * (chSinRedondear[0] + chSinRedondear[1])) / 100
}

/**
 * Handicap de equipo según formato: scramble y foursome lo calculan; best ball
 * y cualquier otro → null (cada jugador juega con su propio handicap).
 */
export function handicapDeEquipo(
  formato: string | null | undefined,
  chSinRedondear: readonly number[],
  handicap?: TeamHandicapConfig | null,
): number | null {
  if (formato === 'scramble') return handicapEquipoScramble(chSinRedondear, handicap)
  if (formato === 'foursome') return handicapEquipoFoursome(chSinRedondear, handicap)
  return null
}

/**
 * `handicapDeEquipo` SIN su redondeo final: el valor continuo del equipo. Solo para convertir el hándicap que escribió
 * el comité a los hoyos de la ronda (`handicapsDeEquipoDelComite`), que necesita la pendiente exacta; lo que se graba
 * o se muestra pasa siempre por `handicapDeEquipo` o `redondearEquipo`.
 */
export function handicapDeEquipoSinRedondear(
  formato: string | null | undefined,
  chSinRedondear: readonly number[],
  handicap?: TeamHandicapConfig | null,
): number | null {
  if (formato === 'scramble') return handicapEquipoScrambleSinRedondear(chSinRedondear, handicap)
  if (formato === 'foursome') return handicapEquipoFoursomeSinRedondear(chSinRedondear, handicap)
  return null
}

/**
 * Handicap de equipo que REPARTE golpes en una ronda de `roundHoles` hoyos (el
 * motor de scramble y foursome). `juego` (`ronda_equipos.handicap_equipo_juego`)
 * ya viene en la escala de los hoyos de la ronda y manda. Sin él (filas creadas
 * antes de que existiera la columna) se parte el completo de 18 hoyos como
 * siempre (`courseHandicapParaHoyos`): los resultados ya jugados no cambian.
 */
export function handicapDeEquipoParaHoyos(
  completo: number | null | undefined,
  juego: number | null | undefined,
  roundHoles: number,
): number {
  if (juego != null) return juego
  return courseHandicapParaHoyos(completo ?? 0, roundHoles)
}
