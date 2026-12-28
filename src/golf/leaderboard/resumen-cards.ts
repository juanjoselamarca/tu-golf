// src/golf/leaderboard/resumen-cards.ts
//
// Tarjetas del tab "Resumen" del scorer del organizador. Proyección PURA de la
// salida del motor (`buildLeaderboardFromLegacy`) — acá no se calcula golf.
//
// Historia: era la CUARTA copia del concepto "quién va mejor en este torneo",
// con una TERCERA definición de "terminado". Las dos mentían en prod:
//  - "N completos" filtraba `rounds.status === 'completed'`, un valor que la
//    columna NUNCA toma (prod: in_progress/closed) → contador clavado en 0.
//  - "Mejor Neto" leía `rounds[0].total_net` con guard `n !== 0`; `total_net`
//    es denormalizada y sólo la escribe /api/game (19 de 77 rondas de prod en
//    0) → la tarjeta rendía "--" con el torneo jugado.
//
// Un concepto, una fuente:
//  - "terminado"        → `isFinishedCard` (el MISMO portero del podio/stats).
//  - "¿tiene datos?"    → `hasPlayData`.
//  - "mejor gross/neto" → `computeTournamentResults` (el PODIO del torneo
//    cerrado). El Resumen muestra literalmente los números del podio: mismo
//    torneo, mismos números en el scorer y en la vista pública.

import { isFinishedCard, hasPlayData } from './board-rules'
import { computeTournamentResults } from './compute-tournament-results'
import { esPrimerLugar, etiquetasConRespaldo } from '@/golf/core/posiciones'
import type { ResultadoIndividual } from '@/app/torneo/[slug]/types'
import type { Player } from '@/lib/golf-data'

/**
 * Un puntero "quién va mejor".
 *
 * `enCurso` distingue el CAMPEÓN del LÍDER PARCIAL, y no es cosmético: es la
 * diferencia entre un resultado y una foto a mitad de vuelta. Decisión de
 * producto (2-ago-2026): el organizador quiere ver la señal mientras se juega,
 * pero etiquetada — mostrar un parcial como si fuera definitivo es la misma
 * clase de número engañoso que este PR vino a matar.
 */
export interface ResumenLider {
  /** Quién va primero. Más de uno = empatados en el primer lugar: se nombran todos, nunca uno solo como ganador. */
  nombres: string[]
  /**
   * Golpes ABSOLUTOS (gross o neto según la tarjeta). Nunca de `total_*`. `null` = empatan a par pero con distintos
   * hoyos jugados o distinto par: no hay un número de golpes que valga para todos.
   */
  score: number | null
  /** Hoyos jugados. Con `enCurso` la UI debe mostrarlo: 68 golpes thru 12 no es
   *  comparable con 68 thru 18, y sin el thru el número miente. */
  thru: number
  /** `true` = todavía no terminó. La UI lo rotula "en curso". */
  enCurso: boolean
  /** Stableford: `score` son PUNTOS de la vista (Gross sin hándicap, Neto con hándicap), no golpes. */
  esPuntos?: boolean
}

export interface ResumenCards {
  /** Total de inscritos que entran al board (mismo filtro que la vista pública). */
  totalJugadores: number
  /** Jugadores con al menos un score (`hasPlayData`). */
  conScore: number
  /** Tarjetas terminadas: cerradas Y completas (`isFinishedCard`). */
  completos: number
  /** Mejor gross: campeón del podio si hay tarjetas terminadas; si no, el líder
   *  parcial marcado `enCurso`. Null sólo si nadie scoreó todavía. */
  mejorGross: ResumenLider | null
  /** Ídem en neto — golpes netos derivados por el motor, nunca `total_net`. */
  mejorNeto: ResumenLider | null
}

const conDatos = (p: Player) => hasPlayData({ holesPlayed: p.holes })

/**
 * Líderes parciales de un ranking ya ordenado por el motor: el primero con datos y los que empatan con él.
 *
 * El orden y el empate los decide `rankEntries` por vs par de los hoyos JUGADOS, que es la comparación correcta a
 * mitad de vuelta y la misma que muestra el board en vivo. Acá sólo se leen: cero golf nuevo.
 */
function lideresParciales(ranking: Player[], golpesDe: (p: Player) => number | undefined): ResumenLider | null {
  const jugando = ranking.filter(conDatos)
  const etiquetas = etiquetasConRespaldo(jugando, (p) => p.claveEmpate ?? undefined, (a, b) => a.total === b.total, () => false)
  const primeros = jugando.filter((_, i) => esPrimerLugar(etiquetas[i]))
  if (primeros.length === 0) return null
  const [uno] = primeros
  const mismoAvance = primeros.every((p) => p.holes === uno.holes && golpesDe(p) === golpesDe(uno))
  return { nombres: primeros.map((p) => p.name), score: mismoAvance ? golpesDe(uno) ?? 0 : null, thru: uno.holes, enCurso: true }
}

export function computeResumenCards(
  players: Player[],
  playersByGross: Player[],
  playersByNeto: Player[],
  parTotal: number,
  /** `porPuntos`: un Stableford. Sus vistas vienen ordenadas por puntos y el mejor de cada una se mide en puntos. */
  { porPuntos = false }: { porPuntos?: boolean } = {},
): ResumenCards {
  // El podio sólo existe cuando hay tarjetas terminadas; devuelve null si no.
  const resultados = computeTournamentResults(playersByGross, playersByNeto, parTotal, null, { porPuntos })
  const marca = porPuntos ? { esPuntos: true } : {}

  const campeones = (lugares: ResultadoIndividual[] | undefined, ranking: Player[]): ResumenLider | null => {
    const primeros = (lugares ?? []).filter((l) => esPrimerLugar(l.etiqueta))
    if (primeros.length === 0) return null
    const thru = ranking.find((p) => p.name === primeros[0].name)?.holes ?? 0
    // Empatan a par; si jugaron pares distintos (tee de damas), no hay un número de golpes que valga para todos.
    const score = primeros.every((l) => l.score === primeros[0].score) ? primeros[0].score : null
    return { nombres: primeros.map((l) => l.name), score, thru, enCurso: false, ...marca }
  }
  const parcial = (ranking: Player[], golpesDe: (p: Player) => number | undefined): ResumenLider | null => {
    const l = lideresParciales(ranking, porPuntos ? (p) => p.total : golpesDe)
    return l ? { ...l, ...marca } : null
  }

  return {
    totalJugadores: players.length,
    conScore: players.filter(conDatos).length,
    completos: players.filter(isFinishedCard).length,
    mejorGross: campeones(resultados?.gross, playersByGross)
      ?? parcial(playersByGross, (p) => p.grossTotal),
    mejorNeto: campeones(resultados?.neto, playersByNeto)
      ?? parcial(playersByNeto.filter((p) => !p.sinIndice), (p) => p.netTotal),
  }
}
