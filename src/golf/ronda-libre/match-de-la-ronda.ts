/**
 * src/golf/ronda-libre/match-de-la-ronda.ts
 *
 * FUENTE ÚNICA del match play de una ronda libre. Lo calculaban por su lado el
 * scorer (`useMatchPlayState`), la vista en vivo/resultados (`buildMatchResult`)
 * y el guardado en el historial (`extrasDeTarjeta`), con tres diferencias que
 * podían dar ganadores distintos para la misma ronda:
 *   - las dos vistas descartaban los hoyos concedidos (filtro `v > 0`);
 *   - el historial repartía golpes con `jugador.handicap` (el índice declarado)
 *     y no con el course handicap de scoring;
 *   - el historial leía los hoyos de la cancha sin `hoyosDeLaVuelta`.
 * Ahora los tres llaman a esta función con los mismos insumos: hoyos de la ronda
 * (par + SI) y el course handicap de scoring de cada jugador.
 */

import { modoDeJuego } from '@/golf/core/rules'
import { parDelMatch } from './formato-tarjeta-de-grupo'
import { calcularMatchPlay, hoyosSinTerminarDelMatch, scoresParaMatch, type MatchResult } from '@/golf/formats/match-play'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import type { RondaLibre } from '@/types/ronda'

type Golpes = Record<string | number, number | null | undefined>

export interface HoyoDelMatch {
  numero: number
  par: number
  stroke_index: number
}

/**
 * Match de los dos jugadores de la ronda, con `perspectivaId` como jugador A (por
 * defecto el primero). `null` si la ronda no es match play, no tiene 2 jugadores,
 * no hay hoyos de cancha o `perspectivaId` no es uno de los dos.
 */
export function matchDeLaRonda(input: {
  ronda: Pick<RondaLibre, 'formato_juego' | 'holes' | 'modo_juego' | 'hoyo_inicio'> & {
    ronda_libre_jugadores: ReadonlyArray<{ id: string; nombre: string }>
  }
  /** Golpes por jugador (id → hoyo → golpes), crudos: se filtran con `scoresParaMatch`. */
  scoresPorJugador: Record<string, Golpes | null | undefined>
  hoyos: readonly HoyoDelMatch[]
  /**
   * Handicap que PUNTÚA por jugador (`courseHandicapsDeRonda().courseHcpMap`): con el %
   * de la ronda ya aplicado. La diferencia entre los dos se juega al 100 %.
   */
  courseHcpPorJugador: Record<string, number | null | undefined>
  perspectivaId?: string
}): MatchResult | null {
  const { ronda, scoresPorJugador, hoyos, courseHcpPorJugador, perspectivaId } = input
  if (ronda.formato_juego !== 'match_play') return null
  const par = parDelMatch(ronda.ronda_libre_jugadores)
  if (!par || hoyos.length === 0) return null
  const [j0, j1] = par
  if (perspectivaId != null && perspectivaId !== j0.id && perspectivaId !== j1.id) return null
  const [a, b] = perspectivaId === j1.id ? [j1, j0] : [j0, j1]

  return calcularMatchPlay(
    scoresParaMatch(scoresPorJugador[a.id]),
    scoresParaMatch(scoresPorJugador[b.id]),
    [...hoyos],
    {
      courseHandicapA: courseHcpPorJugador[a.id] ?? 0,
      courseHandicapB: courseHcpPorJugador[b.id] ?? 0,
      totalHoles: ronda.holes,
      // Misma normalización que la etiqueta y el scorer: null = gross (antes null = neto).
      modo: modoDeJuego(ronda.modo_juego),
      hoyos: hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes),
    },
    { nombreA: a.nombre, nombreB: b.nombre },
  )
}

/**
 * Hoyos que un jugador de la ronda no tiene que anotar: en match play, los que su
 * rival le concedió y los posteriores a decidirse el match. `match` debe venir de
 * `matchDeLaRonda` SIN perspectiva (A = primer jugador). Fuera de match play o si
 * el jugador no es uno de los dos, ninguno. Lo usan los finalizadores para no
 * rellenarlos con par y para saber si la tarjeta está completa.
 */
export function hoyosSinTerminarDeJugador(
  match: MatchResult | null,
  jugadores: ReadonlyArray<{ id: string }>,
  jugadorId: string,
): number[] {
  if (!match) return []
  const perspectiva = perspectivaEnElMatch(jugadores, jugadorId)
  return perspectiva ? hoyosSinTerminarDelMatch(match, perspectiva) : []
}

/**
 * Golpes que recibe un jugador en un hoyo del match, leídos del MOTOR (`calcularMatchPlay`:
 * diferencia de course handicaps al 100 %, repartida por el SI que reparte golpes). Es lo que el
 * scorer dibuja como punto de golpe: no se recalcula con el course handicap completo de cada uno
 * (LB-2: con CH 10 vs 5 en 9 hoyos eso marcaba los SI 1, 6, 7, 8 y 9 en vez de los SI 1 a 5).
 * `match` debe venir de `matchDeLaRonda` SIN perspectiva (A = primer jugador). `null` si no hay
 * match, el jugador no es uno de los dos o el hoyo no es del match.
 */
export function golpesDelMatchEnHoyo(
  match: MatchResult | null,
  jugadores: ReadonlyArray<{ id: string }>,
  jugadorId: string,
  hoyo: number,
): number | null {
  if (!match) return null
  const perspectiva = perspectivaEnElMatch(jugadores, jugadorId)
  if (!perspectiva) return null
  const detalle = match.holes.find(d => d.numero === hoyo)
  if (!detalle) return null
  return perspectiva === 'a' ? detalle.strokesA : detalle.strokesB
}

/** Lado del match de un jugador: el primero de la ronda es A (como en `matchDeLaRonda` sin perspectiva). */
function perspectivaEnElMatch(jugadores: ReadonlyArray<{ id: string }>, jugadorId: string): 'a' | 'b' | null {
  const par = parDelMatch(jugadores)
  return par?.[0].id === jugadorId ? 'a' : par?.[1].id === jugadorId ? 'b' : null
}

/**
 * ¿El scorer trata el match como decidido? `MatchResult.isFinished` (un lado gana por más hoyos de los que quedan, o se
 * jugaron todos) Y ningún hoyo del match quedó sin anotar antes del cierre. Con un hueco (hoyo 3 saltado y 4 arriba tras
 * anotar 6) el resultado anunciado podría cambiar al anotarlo: no se pinta el resultado ni se ofrece cerrar como match
 * decidido hasta completarlo. Fuente única del scorer (aviso, «Finalizar match», hoja); la copa y el en vivo usan
 * `matchDeCopaTerminado`.
 */
export function matchDecidido(match: MatchResult | null): boolean {
  return match?.isFinished === true && hoyoPendienteDelMatch(match) == null
}

/**
 * El hoyo que falta anotar para dar el match por decidido: el motor ya lo cerró (`isFinished`) pero un hoyo anterior al
 * cierre quedó sin anotar (saltado con la fila de hoyos). El scorer lo dice («Falta anotar el hoyo 3») en vez de
 * mostrar «No se juega» sin explicación. `null` si no hay match cerrado o no falta nada. Revisión Fable 02-dic.
 */
export function hoyoPendienteDelMatch(match: MatchResult | null): number | null {
  if (!match?.isFinished) return null
  return match.holes.find(d => d.result === 'not_played' && !d.afterMatchEnd)?.numero ?? null
}

/**
 * Lo que el scorer dice de un match ya decidido (`MatchResult.isFinished`: un lado gana por más hoyos de los que
 * quedan, 4&3, o se jugaron todos): «Benja gana 4&3», «Benja gana 1 UP» o «Match empatado». `null` mientras se
 * juega: si una corrección devuelve el match a estar vivo, el aviso desaparece solo. `match` debe venir de
 * `matchDeLaRonda` SIN perspectiva (A = primer jugador). Con un match decidido el scorer ofrece cerrar sin pasar por
 * los hoyos que no se juegan (`puedeFinalizar`).
 */
export function resultadoDelMatchDecidido(
  match: MatchResult | null,
  jugadores: ReadonlyArray<{ id: string; nombre: string }>,
): string | null {
  if (!match || !matchDecidido(match)) return null
  if (match.winner == null) return 'Match empatado'
  const par = parDelMatch(jugadores)
  const ganador = match.winner === 'a' ? par?.[0] : par?.[1]
  return ganador ? `${ganador.nombre} gana ${match.display}` : null
}

/** ¿El hoyo quedó fuera del match porque ya estaba decidido (el 7, 8 y 9 de un 4&3 a 9 hoyos)? */
export function hoyoFueraDelMatch(match: MatchResult | null, hoyo: number): boolean {
  return match?.holes.find(d => d.numero === hoyo)?.afterMatchEnd === true
}
