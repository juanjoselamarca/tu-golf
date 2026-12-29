/**
 * useScoreboardCalc — hook puro de cálculos derivados del scorer.
 *
 * Extraído desde page.tsx (Task 3 del scorer-refactor, 13-may-2026).
 * Motivación: eliminar estructuralmente el bug class TDZ-via-closure (P1-12,
 * 12-may-2026) donde hasStrokeAdvantage cerraba sobre modoJuego antes de que
 * fuera declarada en el scope inline de ~145 líneas. Al tener cada cálculo
 * su propio scope de función, el orden de declaración está garantizado por TS.
 *
 * REGLA: NO modificar fórmulas. Este hook es un port 1:1 del bloque inline.
 *
 * Cleanup 17-may-2026 (nits del code review Task 3 / Task 5):
 *  - Output agrupado en namespaces (mode / current / totals / nines / neto / flags / display)
 *  - `currentHoleIdx` ahora required — sin él isLastHole y canFinalize quedan mal
 *  - `strokeAdvantageOn(h)` (por número de hoyo) expuesto desde el hook (elimina helper duplicado en page.tsx)
 *  - Dic-2026 (P2 de A1): en match play el NETO total resta los golpes del MOTOR, no el CH completo
 *  - Cálculo envuelto en useMemo para evitar recomputar los 4 for-loops por render
 *  - `modoJuego` / `formatoJuego` consistentes (eliminado uso de `ronda.modo_juego` post-resolución)
 */

import { netoSeAplicaAlTotal } from '@/golf/formats'
import { useMemo } from 'react'
import { strokesRecibidosEnHoyo, puntosStablefordHoyo } from '@/golf/core/scoring'
import { tablaStablefordDeLaRonda } from '@/golf/formats/tabla-stableford'
import { handicapQueJuega } from '@/golf/core/rules'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'
import type { Jugador, RondaLibre, HoleData } from '@/types/ronda'
import { hoyosPorMarcarAlFinalizar } from '@/golf/ronda-libre/tarjeta-historica'
import { golpesDelMatchEnHoyo, hoyosSinTerminarDeJugador, matchDecidido } from '@/golf/ronda-libre/match-de-la-ronda'
import type { MatchResult } from '@/golf/formats/match-play'
import { hoyosQueElCruceNoRellena } from '@/golf/ronda-libre/hoyos-sin-rellenar'
import type { CierreDelCruce } from '@/golf/ronda-libre/cierre-del-cruce'
import { puedeFinalizar } from '@/golf/ronda-libre/progreso-de-ronda'
import { etiquetaDeModalidad } from '@/golf/ronda-libre/etiqueta-modalidad'

export type ModoJuego = 'gross' | 'neto'
export type FormatoJuego = 'stroke_play' | 'stableford' | 'match_play'

export interface ScoreboardCalcInput {
  ronda: Pick<RondaLibre, 'holes' | 'modo_juego' | 'formato_juego' | 'hoyo_inicio' | 'hcp_pct' | 'stableford_points'> & {
    ronda_libre_jugadores?: Jugador[]
  }
  activeJugadorId: string
  jugadores: Jugador[]
  scores: Record<string, Record<number, number>>
  parMap: Record<number, number>
  holeDataMap: Record<number, HoleData>
  playerHcp: Record<string, number>
  /** El jugador activo no tiene índice (`SIN_INDICE`): en neto individual su scorer cuenta gross. */
  sinIndice?: boolean
  currentHole: number
  /** Pre-computed ordenHoyos.indexOf(currentHole). Required — afecta isLastHole y canFinalize. */
  currentHoleIdx: number
  /** Hoyos de la ronda en orden de juego (`hoyosDeLaRonda`). Misma lista que usa la página. */
  hoyos: readonly number[]
  /** Match play: define los hoyos que esta tarjeta no tiene que anotar. */
  matchResult: MatchResult | null
  /** Tarjeta de un cruce de llave (`useCierreDelCruce`): sin terminar, el cierre solo confirma el último hoyo en pantalla. */
  cruce?: CierreDelCruce | null
}

export interface ScoreboardCalc {
  mode: {
    modoJuego: ModoJuego
    formatoJuego: FormatoJuego
    modoLabel: string
    showNet: boolean
    showStableford: boolean
    /**
     * true sólo en stroke play NETO. En esta modalidad el neto = bruto − hándicap
     * total: la asignación de golpes por hoyo (por stroke index) NO cambia el
     * resultado, así que NO se marcan golpes por hoyo (decisión Juanjo 17-jun).
     * En match play y stableford los golpes por hoyo SÍ importan → false.
     */
    isStrokePlayNeto: boolean
    /** Ronda neto y el jugador activo no tiene índice: compite solo en gross. */
    soloGross: boolean
  }
  current: {
    par: number
    score: number | undefined
    holeData: HoleData
    strokesOnHole: number
    strokeAdvantageOnHole: boolean
    currentNetScore: number | null
    currentNetDiff: number | null
    currentStablefordPts: number | null
    isLastHole: boolean
    currentHoleIdx: number
  }
  totals: {
    totalGross: number
    totalParPlayed: number
    totalOverUnder: number
    holesPlayed: number
  }
  nines: {
    f9Gross: number
    f9Par: number
    f9Count: number
    b9Gross: number
    b9Par: number
    b9Count: number
  }
  neto: {
    totalNet: number
    totalStableford: number
    totalNetOverUnder: number
  }
  flags: {
    /** Hoyos que el cierre marcará como par en la tarjeta activa (`hoyosPorMarcarAlFinalizar`). */
    hoyosPorMarcar: number
    /** Cruce de llave con el match sin terminar (`cruceDeLlaveSinTerminar`): nada se marca como par; decide el comité. */
    cruceSinTerminar: boolean
    canFinalize: boolean
    isAboveDoubleBogey: boolean
    showStrokeIndexWarning: boolean
  }
  display: {
    displayOverUnder: number
    displayTotal: number
  }
  /**
   * Punto de golpe en un HOYO (número de hoyo). En match play sale del motor. Reutilizado por
   * MiniScorecardGrid.
   */
  strokeAdvantageOn: (hoyo: number) => boolean
}

export function useScoreboardCalc(input: ScoreboardCalcInput): ScoreboardCalc {
  const {
    ronda,
    activeJugadorId,
    jugadores,
    sinIndice = false,
    scores,
    parMap,
    holeDataMap,
    playerHcp,
    currentHole,
    currentHoleIdx,
    hoyos,
    matchResult,
    cruce = null,
  } = input

  const playerScores = scores[activeJugadorId]
  const rondaJugadores = ronda.ronda_libre_jugadores

  return useMemo<ScoreboardCalc>(() => {
    const totalHoles = ronda.holes

    // CRÍTICO: modoJuego y formatoJuego al TOP del cálculo — fix estructural del
    // bug P1-12 (12-may-2026). No mover.
    const modoJuego: ModoJuego = (ronda.modo_juego ?? 'gross') as ModoJuego
    const formatoJuego: FormatoJuego = (ronda.formato_juego ?? 'stroke_play') as FormatoJuego

    const isLastHole = currentHoleIdx >= totalHoles - 1

    const par = parMap[currentHole] ?? 4
    const score = playerScores?.[currentHole]
    const holeData: HoleData = holeDataMap[currentHole] ?? { numero: currentHole, par, stroke_index: currentHole, yardaje: null }

    // Hoyos DE ESTA RONDA (una de 9 desde el 10 son 10..18), no 1..N.
    let totalGross = 0, totalParPlayed = 0
    for (const h of hoyos) {
      const s = playerScores?.[h]
      if (s != null) { totalGross += s; totalParPlayed += parMap[h] ?? 4 }
    }
    const totalOverUnder = totalGross - totalParPlayed
    const holesPlayed = Object.keys(playerScores ?? {}).length
    // Match play decidido (4&3): se cierra sin pasar por los hoyos que no se juegan.
    const canFinalize = puedeFinalizar(holesPlayed, isLastHole, matchDecidido(matchResult))

    // La misma regla que el cierre (`useFinalizeRonda`): un cruce de llave sin terminar no se rellena.
    const cruceSinTerminar = cruce?.sinTerminar === true
    const hoyosPorMarcar = activeJugadorId
      ? hoyosPorMarcarAlFinalizar([{
          scores: playerScores,
          noRellenar: cruce && cruceSinTerminar
            ? hoyosQueElCruceNoRellena(cruce, activeJugadorId, hoyos)
            : hoyosSinTerminarDeJugador(matchResult, rondaJugadores ?? jugadores, activeJugadorId),
        }], hoyos).length
      : 0

    let f9Gross = 0, f9Par = 0, f9Count = 0
    let b9Gross = 0, b9Par = 0, b9Count = 0
    // OUT/IN por número de hoyo: una ronda de 9 desde el 10 es toda IN.
    for (const h of hoyos) {
      const s = playerScores?.[h]
      if (s == null) continue
      if (h <= 9) { f9Gross += s; f9Par += parMap[h] ?? 4; f9Count++ }
      else { b9Gross += s; b9Par += parMap[h] ?? 4; b9Count++ }
    }

    const esMatchPlay = formatoJuego === 'match_play'
    // Neto individual y sin índice: compite solo en gross, así que su scorer cuenta golpes (ni neto ni puntos netos).
    // El match play sigue como está: ya empezó y se juega por hoyos.
    const soloGross = sinIndice && modoJuego === 'neto' && !esMatchPlay
    // Sin golpes que recibir: el hándicap de cancha de «índice 0» no es 0 en toda cancha (rating distinto del par).
    const hcpForPlayer = soloGross ? 0 : playerHcp[activeJugadorId] ?? 0
    // SI normalizado (permutación 1..N) para ALOCAR golpes: Σ == course handicap
    // aunque el SI de catálogo sea 18h-impar en un loop de 9h. No-op si ya es
    // válido. El SI que se muestra (columna del scorecard) no cambia.
    const siAlloc = normalizedStrokeIndexByHole(Object.values(holeDataMap), totalHoles, hoyos)
    const siCurrent = siAlloc[currentHole] ?? holeData.stroke_index
    const siDelHoyo = (h: number): number => siAlloc[h] ?? holeDataMap[h]?.stroke_index ?? h

    const jug = rondaJugadores ?? jugadores
    const rivalId = jug.length === 2 ? jug.find(j => j.id !== activeJugadorId)?.id : null
    const rivalHcp = rivalId ? (playerHcp[rivalId] ?? 0) : 0

    // Golpes del hoyo que se DIBUJAN (puntos y columna GOLPES). En match play son los del motor
    // (diferencia de CH al 100 %, `golpesDelMatchEnHoyo`), nunca el CH completo de cada uno (LB-2).
    const golpesEnHoyo = (h: number): number => esMatchPlay
      ? (golpesDelMatchEnHoyo(matchResult, jug, activeJugadorId, h) ?? 0)
      : strokesRecibidosEnHoyo(hcpForPlayer, siDelHoyo(h), totalHoles)
    const strokesOnHole = golpesEnHoyo(currentHole)

    // Punto de golpe de ventaja en un HOYO (número de hoyo, no SI: el SI que reparte golpes es
    // `siAlloc`, no el crudo de catálogo). Match play: del motor. Fuera de match play, sin cambios.
    const strokeAdvantageOn = (h: number): boolean => {
      if (esMatchPlay) return golpesEnHoyo(h) > 0
      if (soloGross) return false
      const si = siDelHoyo(h)
      if (modoJuego === 'gross' || jug.length !== 2) return strokesRecibidosEnHoyo(hcpForPlayer, si, totalHoles) > 0
      const myStrokes = strokesRecibidosEnHoyo(hcpForPlayer, si, totalHoles)
      const theirStrokes = strokesRecibidosEnHoyo(rivalHcp, si, totalHoles)
      return myStrokes > theirStrokes
    }
    const strokeAdvantageOnHole = strokeAdvantageOn(currentHole)

    const currentNetScore = score != null ? score - strokesOnHole : null
    const currentNetDiff = currentNetScore != null ? currentNetScore - par : null
    // Puntos: en gross el handicap no entra en juego (`handicapQueJuega`).
    const hcpPuntos = handicapQueJuega(modoJuego, hcpForPlayer)
    // La tabla de la tarjeta (la propia del torneo, copiada al iniciar; la oficial en una ronda libre suelta).
    const tabla = tablaStablefordDeLaRonda(ronda)
    const currentStablefordPts = score != null ? puntosStablefordHoyo(score, par, hcpPuntos, siCurrent, totalHoles, tabla) : null

    let totalNet = 0, totalNetPar = 0, totalStableford = 0
    let missingStrokeIndex = false
    for (const h of hoyos) {
      const s = playerScores?.[h]
      if (s != null) {
        const hd = holeDataMap[h]
        if (!hd?.stroke_index && (modoJuego === 'neto' || formatoJuego === 'stableford')) missingStrokeIndex = true
        const si = siAlloc[h] ?? hd?.stroke_index ?? h
        // Match play: el NETO es el del match (los mismos golpes que los puntos y la columna GOLPES, con la
        // tabla de SI del match); restar el CH completo mostraría un neto que el match no usa.
        const strk = esMatchPlay ? golpesEnHoyo(h) : strokesRecibidosEnHoyo(hcpForPlayer, si, totalHoles)
        totalNet += s - strk
        totalNetPar += parMap[h] ?? 4
        totalStableford += puntosStablefordHoyo(s, parMap[h] ?? 4, hcpPuntos, si, totalHoles, tabla)
      }
    }
    const totalNetOverUnder = totalNet - totalNetPar

    const modoLabel = etiquetaDeModalidad(modoJuego, formatoJuego, ronda.hcp_pct)
    const showNet = modoJuego === 'neto' && formatoJuego !== 'stableford' && !soloGross
    const showStableford = formatoJuego === 'stableford' && !soloGross
    // Neto al total (`netoSeAplicaAlTotal`): sin marcas de golpes por hoyo. Match play neto mantiene showNet pero NO es esto.
    const isStrokePlayNeto = netoSeAplicaAlTotal(formatoJuego, modoJuego)
    const displayOverUnder = showNet ? totalNetOverUnder : totalOverUnder
    const displayTotal = showStableford ? totalStableford : totalGross

    const showStrokeIndexWarning = missingStrokeIndex && (showNet || showStableford)
    const isAboveDoubleBogey = score != null && score > par + 2

    return {
      mode: { modoJuego, formatoJuego, modoLabel, showNet, showStableford, isStrokePlayNeto, soloGross },
      current: {
        par, score, holeData, strokesOnHole, strokeAdvantageOnHole,
        currentNetScore, currentNetDiff, currentStablefordPts,
        isLastHole, currentHoleIdx,
      },
      totals: { totalGross, totalParPlayed, totalOverUnder, holesPlayed },
      nines: { f9Gross, f9Par, f9Count, b9Gross, b9Par, b9Count },
      neto: { totalNet, totalStableford, totalNetOverUnder },
      flags: { hoyosPorMarcar, cruceSinTerminar, canFinalize, isAboveDoubleBogey, showStrokeIndexWarning },
      display: { displayOverUnder, displayTotal },
      strokeAdvantageOn,
    }
  }, [
    ronda.holes,
    hoyos,
    matchResult,
    cruce,
    ronda.modo_juego,
    ronda.formato_juego,
    ronda.hcp_pct,
    ronda.stableford_points,
    rondaJugadores,
    activeJugadorId,
    jugadores,
    playerScores,
    parMap,
    holeDataMap,
    playerHcp,
    sinIndice,
    currentHole,
    currentHoleIdx,
  ])
}
