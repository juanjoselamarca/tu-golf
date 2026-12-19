// src/golf/leaderboard/compute-tournament-results.ts
//
// Resultados oficiales de un torneo cerrado (1° y 2° gross/neto, promedio
// de campo, eagles, birdies). Solo se invoca cuando status === 'closed'
// o 'published' y hay al menos 1 jugador con ronda terminada.

import { isFinishedCard } from './board-rules'
import { formatPuntosStableford, formatScoreDelRanking } from './formato-score'
import { formatVsPar } from '@/golf/share/vs-par'
import { scorePrimarioDeEquipo } from './team-tiebreak'
import { dentroDelCorte, etiquetasConRespaldo, etiquetasPorClaveDeEmpate, lugarDeEtiqueta } from '@/golf/core/posiciones'
import type { Player } from '@/lib/golf-data'
import type { PodiumEntry, TournamentResultados, TeamPodiumEntry } from '@/app/torneo/[slug]/types'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import type { TourneyStats } from './types'

export function computeTournamentResults(
  playersByGross: Player[],
  playersByNeto: Player[],
  parTotal: number,
  stats: TourneyStats | null,
  /**
   * `porPuntos`: un Stableford. Sus vistas llegan ordenadas por PUNTOS (`rankingsDeLasVistas`) y el lugar de cada
   * podio vale sus puntos (`p.total`), no sus golpes. Mismo criterio que la tabla (`TournamentTabs`).
   */
  { porPuntos = false }: { porPuntos?: boolean } = {},
): TournamentResultados | null {
  // Golpes brutos ACUMULADOS. `p.scores` es la tarjeta de la última ronda, así
  // que re-sumarla en un torneo multi-ronda devuelve sólo la vuelta final. El
  // motor ya emite el acumulado en `grossTotal`; la suma queda de respaldo para
  // los datos mock, que no lo traen.
  const grossOf = (p: Player) =>
    p.grossTotal ?? (p.scores || []).reduce((sum: number, s: number | null) => sum + (s ?? 0), 0)

  // Ambos rankings llegan YA ordenados con countback por modo desde
  // `rankEntries` (gross asc por strokes, neto asc por net-vs-par). NO se
  // re-ordena: re-inferir el neto desde el ranking primario rompía el podio
  // en torneos gross-mode (el primario trae vsPar del modo, no net). Solo
  // filtramos finished preservando el orden.
  // "Terminado" lo define `isFinishedCard`: cerrada Y completa. Antes bastaba
  // `status === 'F'`, que en el path legacy sale de `rounds.status` — una acción
  // del organizador que no dice nada sobre cuántos hoyos se cargaron. Prod tiene
  // 3 rondas `closed` con 9 de 18 hoyos: entraban al podio con media tarjeta y
  // ganaban por haber jugado menos.
  const byGross = playersByGross.filter(isFinishedCard)
  const byNeto  = playersByNeto.filter(isFinishedCard)
  if (byGross.length === 0) return null

  const grossLugar = (p: Player) => (porPuntos ? p.total : grossOf(p))
  const grossScore1 = byGross[0] ? grossLugar(byGross[0]) : 0
  const grossScore2 = byGross[1] ? grossLugar(byGross[1]) : 0
  // Golpes netos ABSOLUTOS, leídos del motor. NO se reconstruyen como
  // `total + parTotal`: desde que `total` es vs par de los hoyos JUGADOS, esa
  // suma sólo acierta cuando el jugador completó la vuelta entera de una cancha
  // cuyo par coincide con `parTotal`. En un torneo de 9 hoyos sobre una cancha
  // de par 72 (COPA LB PADRE E HIJO 2026) inflaba el podio en 36 golpes, y en
  // multi-ronda sumaba un solo par por varias vueltas. La fórmula vieja queda
  // de respaldo para rankings sin `netTotal` (datos mock).
  const netoStrokesOf = (p: Player) => p.netTotal ?? p.total + parTotal
  const netoLugar = (p: Player) => (porPuntos ? p.total : netoStrokesOf(p))
  const netoScore1  = byNeto[0]  ? netoLugar(byNeto[0]) : 0
  const netoScore2  = byNeto[1]  ? netoLugar(byNeto[1]) : 0

  const avgGross = byGross.reduce((sum, p) => sum + grossOf(p), 0) / byGross.length

  // Lugar con empates estilo golf, con la clave de empate de CADA ranking (gross y neto
  // vienen de su propio rankEntries): si el countback no separó al 1° del 2°, los dos
  // dicen T1, igual que el podio. Antes numeraba por fila: "1° Juan / 2° Pedro".
  const lugares = (ranking: Player[], score: (p: Player) => number) =>
    etiquetasConRespaldo(ranking, (p) => p.claveEmpate, (a, b) => score(a) === score(b), () => false)
  const lugaresGross = lugares(byGross, grossLugar)
  const lugaresNeto = lugares(byNeto, netoLugar)

  return {
    grossWinner: byGross[0] ? { name: byGross[0].name, score: grossScore1, etiqueta: lugaresGross[0] ?? '1' } : null,
    netoWinner:  byNeto[0]  ? { name: byNeto[0].name,  score: netoScore1, etiqueta: lugaresNeto[0] ?? '1' }  : null,
    grossSecond: byGross[1] ? { name: byGross[1].name, score: grossScore2, etiqueta: lugaresGross[1] ?? '2' } : null,
    netoSecond:  byNeto[1]  ? { name: byNeto[1].name,  score: netoScore2, etiqueta: lugaresNeto[1] ?? '2' }  : null,
    avgField: avgGross,
    totalEagles:  stats?.eagles  ?? 0,
    totalBirdies: stats?.birdies ?? 0,
    ...(porPuntos ? { porPuntos: true } : {}),
  }
}

/** Forma mínima de un standing de equipo para el podio. La cumplen
 *  ScrambleTeamResult / FoursomeTeamResult / BestBallTeamResult. */
export interface TeamStandingForPodium {
  teamId: string
  teamNombre: string
  overUnderGross: number
  overUnderNeto: number
  totalStableford: number
  holesPlayed: number
  /** Clave de empate de `rankTeamsWithCountback`. Sin ella (standings sin ordenar por el motor), por score. */
  claveEmpate?: string | null
}

/**
 * Convierte standings de equipo YA ordenados (con desempate) en entradas de
 * podio, en el modo/formato del torneo. Fuente única del "quién ganó" de equipos:
 * la usan el podio de resultados (limit 3) y la tarjeta de compartir (limit 5).
 */
export function buildTeamPodium(
  orderedTeams: TeamStandingForPodium[],
  memberNames: Record<string, string[]>,
  modo: ModoJuego,
  formato: FormatoJuego,
  limit: number = 3,
): TeamPodiumEntry[] {
  const isStableford = formato === 'stableford'
  // Lugar con empates estilo golf, sobre el field completo y con la misma clave que
  // la tabla: si el countback no separó a dos equipos, el podio dice T1 y T1.
  const primario = (t: TeamStandingForPodium) => scorePrimarioDeEquipo(t, formato, modo)
  const etiquetas = etiquetasConRespaldo(
    orderedTeams,
    (t) => t.claveEmpate,
    (a, b) => primario(a) === primario(b),
    (t) => t.holesPlayed === 0,
  )
  return orderedTeams
    .map((t, i) => ({ t, etiqueta: etiquetas[i] }))
    // Corte por LUGAR, no por filas: con 1, 2, T3, T3 entran los dos T3.
    .filter(({ t, etiqueta }) => t.holesPlayed > 0 && dentroDelCorte(etiqueta, limit))
    .map(({ t, etiqueta }) => ({
      pos: lugarDeEtiqueta(etiqueta) as number,
      etiqueta: etiqueta as string,
      name: t.teamNombre,
      members: (memberNames[t.teamId] ?? []).join(' / '),
      score: isStableford
        ? formatPuntosStableford(t.totalStableford, { conUnidad: true })
        : formatVsPar(modo === 'neto' ? t.overUnderNeto : t.overUnderGross),
    }))
}

/**
 * Podio individual desde el ranking PRIMARIO ya ordenado con countback: el lugar sale de la misma clave de empate
 * que la tabla (T1 y T1 si el countback no los separó) y el corte es por LUGAR (con 1, 2, T3, T3 entran los dos
 * T3). Quien no jugó (clave null) no tiene lugar y no entra. Fuente única del podio, el WhatsApp y la imagen.
 */
export function podioIndividual(players: readonly Player[], limite: number, rankingPorPuntos: boolean): PodiumEntry[] {
  const etiquetas = etiquetasPorClaveDeEmpate(players, (p) => p.claveEmpate)
  return players.flatMap((p, i) => {
    const etiqueta = etiquetas[i]
    if (etiqueta == null || !dentroDelCorte(etiqueta, limite)) return []
    return [{
      pos: lugarDeEtiqueta(etiqueta) as number,
      etiqueta,
      name: p.name,
      score: formatScoreDelRanking(p.total, rankingPorPuntos, { conUnidad: true }),
    }]
  })
}

/**
 * Resultados de un torneo por equipos: arma el podio de parejas (top-3) desde
 * los standings YA ordenados con desempate. Devuelve un TournamentResultados con
 * `teamPodium` seteado y el podio individual en null, o `null` si ningún equipo
 * jugó. Reemplaza al podio individual que mostraba `computeTournamentResults`.
 */
export function computeTeamTournamentResults(
  orderedTeams: TeamStandingForPodium[],
  memberNames: Record<string, string[]>,
  modo: ModoJuego,
  formato: FormatoJuego,
): TournamentResultados | null {
  const teamPodium = buildTeamPodium(orderedTeams, memberNames, modo, formato, 3)
  if (teamPodium.length === 0) return null

  return {
    grossWinner: null,
    netoWinner: null,
    grossSecond: null,
    netoSecond: null,
    avgField: 0,
    totalEagles: 0,
    totalBirdies: 0,
    teamPodium,
  }
}
