/**
 * src/golf/ronda-libre/tarjeta-para-historial.ts
 *
 * FUENTE ÚNICA (pura) de la tarjeta que va al historial: resultado del match
 * desde la perspectiva del jugador y ajuste WHS de los hoyos que no terminó
 * (concedidos, ganados sin terminar, no jugados tras decidirse el match). La usan
 * el guardado (`contextoDeTarjeta`, que carga hoyos y course handicaps de la base)
 * y "Resumen de tu ronda" (vista previa con los mismos datos que ya tiene la
 * pantalla). Excepción (#1055): si el jugador juega una ficha de otro género que
 * la de la ronda, el guardado usa el par, el SI y el course handicap de SU ficha
 * en los estimados (`hoyosDelJugador`, `courseHcpPorJugador`) y la vista previa
 * todavía no (usa los de la ronda): sus estimados pueden diferir en un golpe.
 * Seguimiento pendiente en el PR #1062 (toca la UI del scorer, después del LB Open).
 */

import { ajustarTarjetaParaHistorial, type HoyoEstimado } from '@/golf/core/ajuste-whs'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'
import { hoyosNoJugadosDelMatch, resultadoDesdePerspectiva } from '@/golf/formats/match-play'
import { matchDeLaRonda, type HoyoDelMatch } from './match-de-la-ronda'
import type { RondaLibre } from '@/types/ronda'

type Golpes = Record<string | number, number | null | undefined>

export interface TarjetaParaHistorial {
  /** Golpes listos para el historial (con los hoyos sin terminar ya estimados). */
  scores: Golpes
  /** "Ganó 3&2" / "Perdió 1 UP" / "Empate" / "Sin terminar (2 UP)"; `null` fuera de match play. */
  matchResult: string | null
  /** Hoyos cuyo score es una estimación WHS. */
  estimados: HoyoEstimado[]
}

export function tarjetaParaHistorial(input: {
  ronda: Pick<RondaLibre, 'formato_juego' | 'holes' | 'modo_juego' | 'hoyo_inicio'> & {
    ronda_libre_jugadores: ReadonlyArray<{ id: string; nombre: string }>
  }
  jugadorId: string
  /** La tarjeta que se guarda. */
  scores: Golpes
  /** Tarjetas de todos los jugadores (el match necesita al rival). */
  scoresPorJugador: Record<string, Golpes | null | undefined>
  /** Hoyos de la ronda en orden de juego (`hoyosDeLaRonda`). */
  hoyos: readonly number[]
  parMap: Record<number, number>
  /** Par y SI de cada hoyo de la ronda (los del scorer / `loadRondaLibre`). */
  hoyosConSi: readonly HoyoDelMatch[]
  /**
   * Par y SI de la ficha del jugador cuando no es la de la ronda (#1055: un varón en una ronda sobre la ficha DAMAS).
   * Solo para SUS estimados WHS (par neto con su SI); el match se sigue decidiendo con `hoyosConSi`, la tabla del match.
   */
  hoyosDelJugador?: readonly HoyoDelMatch[]
  /**
   * Handicap que PUNTÚA por jugador (`courseHandicapsDeRonda().courseHcpMap`, con el
   * % de la ronda): decide el match.
   */
  handicapDeJuegoPorJugador: Record<string, number | null | undefined>
  /**
   * Course handicap COMPLETO por jugador (`courseHcpCompletoMap`): el ajuste WHS de
   * los hoyos sin terminar. WHS Regla 3.1b: el doble bogey neto usa SIEMPRE el
   * course handicap completo, aunque la competencia se juegue con un %.
   */
  courseHcpPorJugador: Record<string, number | null | undefined>
  /** Jugadores sin índice declarado (WHS 3.1b: tope par + 5). */
  sinIndice: ReadonlySet<string>
  /**
   * Golpes que el jugador corrigió en un hoyo ESTIMADO (antes de guardar). Sólo
   * cambian la tarjeta del índice: el match se calcula con lo anotado en cancha (un
   * hoyo concedido se perdió, aunque después recuerdes que ibas a hacer 4).
   */
  correcciones?: Readonly<Record<number, number>>
}): TarjetaParaHistorial {
  const { ronda, jugadorId, scoresPorJugador, hoyos, parMap, hoyosConSi, handicapDeJuegoPorJugador, courseHcpPorJugador, sinIndice } = input
  // Sólo el match play tiene hoyos concedidos: el resto pasa tal cual.
  if (ronda.formato_juego !== 'match_play') return { scores: input.scores, matchResult: null, estimados: [] }

  const match = matchDeLaRonda({
    ronda, scoresPorJugador: { ...scoresPorJugador, [jugadorId]: input.scores }, hoyos: hoyosConSi,
    courseHcpPorJugador: handicapDeJuegoPorJugador, perspectivaId: jugadorId,
  })
  const rival = ronda.ronda_libre_jugadores.find(j => j.id !== jugadorId)
  const ajuste = ajustarTarjetaParaHistorial({
    scores: input.scores,
    hoyos,
    parMap,
    siPorHoyo: normalizedStrokeIndexByHole([...(input.hoyosDelJugador ?? hoyosConSi)], ronda.holes ?? 18, hoyos),
    courseHcp: sinIndice.has(jugadorId) ? null : (courseHcpPorJugador[jugadorId] ?? 0),
    totalHoyos: ronda.holes ?? 18,
    rival: rival ? {
      scores: scoresPorJugador[rival.id] ?? {},
      courseHcp: courseHcpPorJugador[rival.id] ?? 0,
      // Con ficha propia del dueño (#1055), el rival sigue en la de la ronda: sus golpes, con el SI de la ronda.
      ...(input.hoyosDelJugador ? { siPorHoyo: normalizedStrokeIndexByHole([...hoyosConSi], ronda.holes ?? 18, hoyos) } : {}),
    } : null,
    hoyosNoJugados: match ? hoyosNoJugadosDelMatch(match) : [],
  })
  // Una corrección es el score real del jugador en ese hoyo: reemplaza la estimación
  // y el hoyo deja de ser estimado. Sólo sobre hoyos estimados (el resto lo anotó en cancha).
  const corregidos = new Set<number>()
  const scores = { ...ajuste.scores }
  for (const e of ajuste.estimados) {
    const c = input.correcciones?.[e.hoyo]
    if (typeof c === 'number' && Number.isInteger(c) && c >= 1) { scores[e.hoyo] = c; corregidos.add(e.hoyo) }
  }
  return {
    scores,
    matchResult: match ? resultadoDesdePerspectiva(match, 'a') : null,
    estimados: ajuste.estimados.filter(e => !corregidos.has(e.hoyo)),
  }
}
