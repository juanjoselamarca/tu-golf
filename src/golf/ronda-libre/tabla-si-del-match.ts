/**
 * src/golf/ronda-libre/tabla-si-del-match.ts
 *
 * Tabla de stroke index de un MATCH PLAY neto de ronda libre (LB-22, LB Open dic-2026).
 *
 * En match play los golpes de ventaja los recibe un solo jugador, el de MAYOR course handicap
 * (`calcularDiferenciaHandicap`, 100 % de la diferencia), y caen en los hoyos más difíciles PARA
 * ÉL: los de su tabla de SI. Si el que recibe juega otra carta (una dama con la carta DAMAS en un
 * match contra un varón), la tabla es la de esa carta, no la de la ronda.
 *
 * Motor puro: decide QUÉ carta manda y aplica su SI a los hoyos. Leerla y congelarla es de la
 * capa de datos: `fijarTablaDeSiDelMatch` (escritura) y `fetchHoyosDeLaRondaLibre` (lectura).
 */

import { modoDeJuego } from '@/golf/core/rules'
import { parDelMatch } from './formato-tarjeta-de-grupo'
import { esHandicapUsable, golpesALaDiferenciaDelMasBajo } from '@/golf/formats/match-play'

export interface JugadorDelMatchParaSi {
  /** Course handicap con el que juega el match (el que PUNTÚA, `courseHandicapsDeRonda`). */
  courseHandicap: number | null | undefined
  /** Carta (`courses.id`) del tee resuelto del jugador. `null` = no se sabe. */
  cartaDelTee: string | null | undefined
}

export interface MatchParaTablaDeSi {
  formato_juego: string | null | undefined
  modo_juego: string | null | undefined
  /** Carta de la ronda (`rondas_libres.course_id`). */
  course_id: string | null | undefined
  jugadores: readonly JugadorDelMatchParaSi[]
}

/**
 * Carta cuya tabla de SI reparte los golpes del match, o `null` si rige la de la ronda.
 * Distinta de `null` solo en match play NETO, con 2 jugadores, course handicaps distintos (y
 * usables) y una carta del que recibe golpes conocida y distinta de la carta de la ronda.
 */
export function canchaDeLaTablaDeSi(input: MatchParaTablaDeSi): string | null {
  if (input.formato_juego !== 'match_play') return null
  if (modoDeJuego(input.modo_juego) !== 'neto') return null
  const par = parDelMatch(input.jugadores)
  if (!par) return null
  const [a, b] = par
  // Misma regla que el motor: sin CH usable de alguno, nadie recibe.
  if (!esHandicapUsable(a.courseHandicap) || !esHandicapUsable(b.courseHandicap)) return null
  const golpes = golpesALaDiferenciaDelMasBajo([a.courseHandicap, b.courseHandicap])
  const receptor = golpes[0] > 0 ? a : golpes[1] > 0 ? b : null
  if (!receptor?.cartaDelTee || !input.course_id) return null
  return receptor.cartaDelTee === input.course_id ? null : receptor.cartaDelTee
}

/** SI válido de un hoyo: entero ≥ 1. */
function esSiValido(si: unknown): si is number {
  return typeof si === 'number' && Number.isInteger(si) && si >= 1
}

/**
 * Los hoyos de la ronda con el SI de la carta del match (`si`, por número de hoyo). TODO O NADA:
 * si a algún hoyo le falta su SI en esa carta, es inválido o se REPITE entre los hoyos de la ronda,
 * devuelve los hoyos tal cual. Mezclar dos tablas (o una carta con un SI duplicado) daría dos golpes
 * en el mismo nivel de dificultad y regalaría o comería golpes.
 */
export function conLaTablaDeSi<H extends { numero: number; stroke_index: number | null }>(
  hoyos: readonly H[],
  si: ReadonlyArray<{ numero: number; stroke_index: number | null | undefined }>,
): H[] {
  const porNumero = new Map(si.map(h => [h.numero, h.stroke_index]))
  if (hoyos.length === 0 || !hoyos.every(h => esSiValido(porNumero.get(h.numero)))) return [...hoyos]
  const nuevos = hoyos.map(h => porNumero.get(h.numero) as number)
  if (new Set(nuevos).size !== nuevos.length) return [...hoyos]
  return hoyos.map((h, i) => ({ ...h, stroke_index: nuevos[i] }))
}
