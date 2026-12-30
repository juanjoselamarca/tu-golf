// src/golf/leaderboard/build-from-ronda-libre.ts
//
// Construye los leaderboards a partir de scores agregados de rondas libres
// vinculadas a tournament_groups (path NUEVO). Devuelve TRES rankings
// paralelos (gross, neto, primario según modo del torneo) más los inputs
// de GWI para el live tracker.

import { strokesRecibidosEnHoyo, puntosStablefordHoyo } from '@/golf/core/scoring'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'
import { handicapQueJuega } from '@/golf/core/rules'
import { participaEnGwi, type JugadorGWIInput } from '@/golf/stats/gwi'
import type { PlayerConHandicap } from '@/lib/golf-data'
import type { DBRondaLibreJugador } from '@/app/torneo/[slug]/types'
import type {
  LeaderboardEntry,
  TournamentLeaderboardContext,
} from './types'
import { rankEntries, rankingsDeLasVistas, puntosDeLasVistas, type RankingMode } from './rank-entries'
import { parOfPlayedHoles } from './board-rules'

export interface RondaLibreLeaderboardOutput {
  /** Ranking primario: stableford-points si formatoJuego === 'stableford',
   *  si no por el modo elegido por el torneo (gross o neto). Mantiene la
   *  compat con el comportamiento previo del leaderboard. */
  players: PlayerConHandicap[]
  /** Ranking forzado por gross (todos los formatos excepto match_play). */
  playersByGross: PlayerConHandicap[]
  /** Ranking forzado por neto (todos los formatos excepto match_play). */
  playersByNeto: PlayerConHandicap[]
  gwiInputs: JugadorGWIInput[]
}

export function buildLeaderboardFromRondaLibre(
  jugadores: DBRondaLibreJugador[],
  ctx: TournamentLeaderboardContext,
): RondaLibreLeaderboardOutput {
  const { parTotal, totalHoyos, modoJuego, formatoJuego, courseHoles } = ctx
  // Los puntos del torneo (tabla propia o la oficial). Ausente = la oficial.
  const tabla = ctx.tablaStableford
  const holeMap = new Map(courseHoles.map((h) => [h.numero, h]))
  // Normaliza el stroke_index a permutación 1..N para ALOCAR golpes: garantiza
  // que Σ golpes == course handicap de la ronda aunque el SI de catálogo sea
  // 18h-impar en un loop de 9h (bug "net +12 Don Jorge" en el path de equipos,
  // #245/#246 — aquí el gemelo individual). No cambia el SI que se MUESTRA.
  // No-op si el SI ya es una permutación válida (18h post-migración de catálogo).
  const siAlloc = normalizedStrokeIndexByHole(courseHoles, totalHoyos)

  // ── Entries crudos (cero sort, cero countback, cero conversión a Player). ──
  const entries: LeaderboardEntry[] = jugadores.map((j) => {
    // null = no tiene hándicap: el 0 solo cuadra la cuenta del gross, `sinIndice` lo saca de todo lo neto.
    const hcp = j.handicap ?? 0
    // Los PUNTOS stableford reparten sólo los golpes que la modalidad pone en
    // juego (`handicapQueJuega`): en gross, ninguno. El neto (tab "Neto") sigue
    // con el course handicap completo — es neto aunque el torneo se juegue gross.
    const hcpPuntos = handicapQueJuega(modoJuego, hcp)
    const scoresMap = j.scores || {}
    const scoreArr = new Array(totalHoyos).fill(null) as (number | null)[]
    const netScores = new Array(totalHoyos).fill(null) as (number | null)[]
    let grossTotal = 0, netTotal = 0, stablefordTotal = 0, holesPlayed = 0

    for (let h = 1; h <= totalHoyos; h++) {
      const gross = scoresMap[String(h)]
      if (gross != null) {
        scoreArr[h - 1] = gross
        grossTotal += gross
        const hole = holeMap.get(h)
        const strokes = hole ? strokesRecibidosEnHoyo(hcp, (siAlloc[hole.numero] ?? hole.stroke_index), totalHoyos) : 0
        netScores[h - 1] = gross - strokes
        netTotal += gross - strokes
        if (hole) stablefordTotal += puntosStablefordHoyo(gross, hole.par, hcpPuntos, (siAlloc[hole.numero] ?? hole.stroke_index), totalHoyos, tabla)
        holesPlayed++
      }
    }

    // Mismo concepto que el board de torneo → misma función. La versión inline
    // que vivía acá no deduplicaba por nº de hoyo, así que una cancha
    // multi-recorrido (filas repetidas en `course_holes`) inflaba el par.
    const parPlayed = parOfPlayedHoles(
      courseHoles,
      scoreArr.map((s, i) => (s != null ? i + 1 : 0)).filter((n) => n > 0),
    )

    // Puntos por hoyo repartiendo `hcpDeLosPuntos` golpes (0 = la vista Gross, el course handicap = la Neto).
    const puntosPorHoyo = (hcpDeLosPuntos: number): number[] => Array.from({ length: totalHoyos }, (_, i) => {
      const h = i + 1
      const gross = scoreArr[i] ?? 0
      if (gross === 0) return 0
      const hole = holeMap.get(h)
      if (!hole) return 0
      return puntosStablefordHoyo(gross, hole.par, hcpDeLosPuntos, (siAlloc[hole.numero] ?? hole.stroke_index), totalHoyos, tabla)
    })
    const esStableford = formatoJuego === 'stableford'
    const stablefordScores: number[] = esStableford ? puntosPorHoyo(hcpPuntos) : []
    const stablefordPorVista = esStableford ? puntosDeLasVistas(puntosPorHoyo(0), puntosPorHoyo(hcp)) : undefined

    return {
      id: j.id,
      name: j.nombre,
      handicap: hcp,
      ...(j.handicap == null ? { sinIndice: true } : {}),
      hcpDisplay: j.handicap_display ?? hcp,
      grossTotal,
      netTotal,
      stablefordTotal,
      stablefordScores,
      ...(stablefordPorVista ? { stablefordPorVista } : {}),
      vsPar: holesPlayed > 0 ? grossTotal - parPlayed : 0,
      parPlayed,
      holesPlayed,
      roundsPlayed: 1,
      scores: scoreArr,
      netScores,
      status: (holesPlayed >= totalHoyos ? 'F' : 'live') as 'F' | 'live',
    }
  })

  const primaryMode: RankingMode = formatoJuego === 'stableford' ? 'stableford' : modoJuego
  const rankOpts = { parTotal, formatoJuego, desempate: ctx.desempate }
  const primaryOpts = { ...rankOpts, puntosConHandicap: modoJuego === 'neto' }

  const players = rankEntries(entries, primaryMode, primaryOpts).players
  // Las vistas Gross/Neto: en un Stableford, por puntos (sin y con hándicap); si no, por golpes.
  const vistas = rankingsDeLasVistas(entries, rankOpts)
  const playersByGross = vistas.gross.players
  const playersByNeto = vistas.neto.players

  // ── GWI inputs (independientes del orden — mismo behavior que antes). ──
  const gwiInputs: JugadorGWIInput[] = jugadores.filter((j) => participaEnGwi(j.handicap, modoJuego)).map((j) => {
    // Neto/stableford del GWI usan el course handicap (j.handicap), igual que el
    // board; pero handicapIndex del GWI modela varianza por SKILL → índice crudo
    // (j.handicap_index) cuando está disponible. Fallback a j.handicap. Sin hándicap (solo en gross, `participaEnGwi`)
    // no recibe golpes.
    const hcp = j.handicap ?? 0
    const hcpIndex = j.handicap_index ?? j.handicap
    const scoresMap = j.scores || {}
    let overUnderGross = 0, overUnderNeto = 0, totalSF = 0, hoyosComp = 0

    for (let h = 1; h <= totalHoyos; h++) {
      const gross = scoresMap[String(h)]
      if (gross == null) continue
      const hole = holeMap.get(h)
      if (!hole) continue
      hoyosComp++
      overUnderGross += gross - hole.par
      overUnderNeto += (gross - strokesRecibidosEnHoyo(hcp, (siAlloc[hole.numero] ?? hole.stroke_index), totalHoyos)) - hole.par
      totalSF += puntosStablefordHoyo(gross, hole.par, handicapQueJuega(modoJuego, hcp), (siAlloc[hole.numero] ?? hole.stroke_index), totalHoyos, tabla)
    }

    const currentScore = formatoJuego === 'stableford'
      ? totalSF
      : modoJuego === 'neto' ? overUnderNeto : overUnderGross

    return {
      id:                   j.id,
      nombre:               j.nombre,
      handicapIndex:        hcpIndex,
      currentScore,
      hoyosCompletados:     hoyosComp,
      modoJuego,
      formatoJuego,
      historicalAvg:        null,
      historicalRoundsCount: 0,
      courseAvg:            null,
      courseRoundsCount:    0,
      patterns:             null,
    } satisfies JugadorGWIInput
  })

  return { players, playersByGross, playersByNeto, gwiInputs }
}
