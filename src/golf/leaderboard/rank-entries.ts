// src/golf/leaderboard/rank-entries.ts
//
// Convierte LeaderboardEntry[] en Player[] ordenados por un criterio
// específico (gross / neto / stableford-points) con countback aplicado.
//
// Se usa en los dos builders (ronda libre y legacy) para producir los
// rankings paralelos que alimentan el toggle Gross/Neto del leaderboard.
// El countback es INDEPENDIENTE por modo: dos jugadores empatados en
// gross pueden romperse al revés que en neto, y está bien — son tablas
// distintas.

import { applyCountback } from '@/golf/core/countback'
import type { CountbackMode, CountbackPlayer, CountbackResult } from '@/golf/core/countback'
import { compararEmpatados, type Desempate } from '@/golf/core/desempate'
import type { FormatoJuego } from '@/golf/core/rules'
import type { PlayerConHandicap } from '@/lib/golf-data'
import type { LeaderboardEntry, PuntosDeLaVista, VistaDelBoard } from './types'
import { hasPlayData } from './board-rules'

export type RankingMode = 'gross' | 'neto' | 'stableford'

export interface RankedOutput {
  /** Players ordenados (sort + countback aplicado), listos para render. */
  players: PlayerConHandicap[]
  /** order[i] = índice del entry original (input `entries`) cuyo Player
   *  quedó en la posición final i. Necesario para mapear datos del entry
   *  (todayVsPar, dbPlayerId) al orden FINAL — el `sortFor` previo solo
   *  da el orden pre-countback. */
  order: number[]
}

/** Score vs par del entry según el modo de ranking. Es el número que
 *  termina en Player.total (la columna SCORE del leaderboard).
 *  La referencia es `e.parPlayed` — el par de los hoyos REALMENTE jugados —
 *  para que un jugador a mitad de vuelta no aparezca líder bajo par por el
 *  solo hecho de haber jugado poco. Sin `parPlayed` (entries viejos) cae al
 *  par de la vuelta completa × rondas. */
function vsParFor(e: LeaderboardEntry, mode: RankingMode, parTotal: number): number {
  if (mode === 'stableford') return e.stablefordTotal
  if (e.holesPlayed === 0) return 0
  const total = mode === 'gross' ? e.grossTotal : e.netTotal
  const rp = e.roundsPlayed ?? 1
  const reference = e.parPlayed ?? parTotal * Math.max(1, rp)
  return total - reference
}

/** Sentinela de "sin datos": ordena al final sin romper la aritmética del
 *  countback (un Infinity sí la rompería). */
const NO_DATA_SORT = 9999

/**
 * ¿La tarjeta está terminada? Sólo entre tarjetas completas corresponde el
 * countback: compara los últimos 9/6/3/1 hoyos, y un hoyo sin score entra a esa
 * suma como 0 golpes — con vueltas a medias el desempate se lo lleva siempre el
 * que menos jugó.
 *
 * Se mide sobre `scores`, la tarjeta que lee el countback (en neto se exige
 * además `netScores` completo, más abajo), y no sobre el contador `holesPlayed`. No son lo mismo: una ronda con
 * sólo los totales cargados suma hoyos al contador pero llega con la tarjeta
 * vacía, y esos nulls se leen como ceros que barren todos los segmentos — el
 * jugador sin tarjeta le ganaba a una vuelta real del mismo score.
 */
function cardIsComplete(e: LeaderboardEntry, holeCount: number): boolean {
  if (e.holesPlayed === 0) return false
  return cardHoleCount(e) >= holeCount
}

/** Hoyos con score en la tarjeta. Puede ser menor que `holesPlayed` cuando la
 *  ronda trae sólo totales cargados, sin detalle por hoyo. */
function cardHoleCount(e: LeaderboardEntry): number {
  return hoyosConDato(e.scores)
}

function hoyosConDato(tarjeta: readonly (number | null)[] | undefined): number {
  return (tarjeta ?? []).filter((s) => s != null).length
}

/**
 * Valor por el que se ORDENA (y por el que el countback detecta empates).
 *
 * En gross/neto es el score VS PAR, no el total de golpes crudos: a mitad de
 * vuelta el total crudo premia al que menos jugó, y el board ponía primero al
 * que llevaba 3 hoyos por encima del que había terminado bajo par. Los
 * jugadores sin datos van al final, nunca al medio.
 *
 * lower-is-better en gross/neto, higher-is-better en stableford (el countback
 * recibe la dirección vía `cbMode`).
 */
function primaryScoreFor(e: LeaderboardEntry, mode: RankingMode, parTotal: number): number {
  if (mode === 'stableford') {
    // En stableford gana el más alto, así que "sin datos" es el más bajo
    // posible. Devolver 0 lo empataría con un doble bogey real y el countback
    // le colgaría un "(empate)" a alguien que no jugó.
    return e.holesPlayed === 0 ? -NO_DATA_SORT : e.stablefordTotal
  }
  if (e.holesPlayed === 0) return NO_DATA_SORT
  return vsParFor(e, mode, parTotal)
}

export interface RankEntriesOptions {
  /** parTotal de la(s) ronda(s). Solo se usa para calcular vsPar en gross/neto. */
  parTotal: number
  /** Formato del torneo (gobierna el modo del countback). */
  formatoJuego: FormatoJuego
  /** Qué hace el torneo con un empate (`desempateDelTorneo`). Con 'empate' no corre el countback: comparten lugar. */
  desempate: Desempate
  /**
   * Los puntos de un ranking 'stableford' se cuentan CON hándicap: quien no tiene queda fuera de la clasificación.
   * En 'neto' es siempre así; en 'gross' nunca.
   */
  puntosConHandicap?: boolean
  /** Función para extraer el nombre. Permite que un mismo `entries` produzca varios
   *  rankings con nombres "Juan (gross)" / "Juan (neto)" si hiciera falta. Por defecto, e.name. */
  nameOf?: (e: LeaderboardEntry, index: number) => string
}

/**
 * Toma una lista de entries crudos y produce Player[] ordenado + countback
 * aplicado para el modo elegido, junto con el `order` final (índice de cada
 * entry original en la posición resultante). Cero side-effects.
 *
 * Bug corregido vs versión previa:
 * - cbMode depende del `mode` (de la VISTA), no del `formatoJuego` del
 *   torneo. Antes: torneo stableford con tab gross usaba higher_wins → en
 *   empate elegía al jugador con MÁS strokes (bug). Ahora: gross → lower,
 *   neto → lower, stableford-points → higher.
 * - Devuelve `order` final para que el caller pueda mapear datos del entry
 *   (todayVsPar, dbPlayerId) al orden POST-countback, no al pre-sort.
 */
export function rankEntries(
  entries: LeaderboardEntry[],
  mode: RankingMode,
  opts: RankEntriesOptions,
): RankedOutput {
  if (entries.length === 0) return { players: [], order: [] }

  const { parTotal, desempate } = opts
  const nameOf = opts.nameOf ?? ((e) => e.name)
  // Sin hándicap no hay neto: compite solo en gross. Va al final, sin posición y con su gross a la vista.
  const esNeto = mode === 'neto' || (mode === 'stableford' && opts.puntosConHandicap === true)
  const soloGross = (e: LeaderboardEntry) => esNeto && e.sinIndice === true
  const modoGross: RankingMode = mode === 'stableford' ? 'stableford' : 'gross'
  /** El entry y el modo con que se lee su score: el de la vista, o su gross si queda fuera del neto. */
  const conSuGross = (e: LeaderboardEntry): LeaderboardEntry =>
    e.stablefordPorVista ? { ...e, stablefordTotal: e.stablefordPorVista.gross.total } : e
  const primarioDe = (e: LeaderboardEntry) =>
    soloGross(e) ? primaryScoreFor(conSuGross(e), modoGross, parTotal) : primaryScoreFor(e, mode, parTotal)

  // Sort por el modo elegido. stableford siempre higher-wins.
  // Llevamos también el índice original del entry para que el countback
  // pueda devolver el orden final POST-tiebreak con el dato preservado.
  const indexed = entries.map((e, i) => ({ entry: e, originalIndex: i }))
  const sorted = [...indexed].sort((a, b) => {
    const aFuera = Number(soloGross(a.entry)) - Number(soloGross(b.entry))
    if (aFuera !== 0) return aFuera
    const av = primarioDe(a.entry)
    const bv = primarioDe(b.entry)
    // stableford: más alto primero. gross/neto ("a par"): más bajo primero.
    const byScore = mode === 'stableford' ? bv - av : av - bv
    if (byScore !== 0) return byScore
    // Empatados en score: arriba el que lleva MÁS hoyos. Convención de board en
    // vivo, y evita que una vuelta apenas empezada encabece por casualidad.
    const byHoles = b.entry.holesPlayed - a.entry.holesPlayed
    if (byHoles !== 0) return byHoles
    // Sigue el empate: arriba el que tiene tarjeta hoyo a hoyo. Una ronda con
    // sólo los totales cargados no puede ponerse sobre una vuelta detallada.
    const byCard = cardHoleCount(b.entry) - cardHoleCount(a.entry)
    if (byCard !== 0 || desempate !== 'empate') return byCard
    // Van a quedar empatados: un orden que no dependa de cómo llegaron de la base.
    return compararEmpatados(
      { nombre: nameOf(a.entry, a.originalIndex), id: a.entry.id ?? '' },
      { nombre: nameOf(b.entry, b.originalIndex), id: b.entry.id ?? '' },
    )
  })

  // Countback: dirección la decide el MODO de la vista, no el formato del
  // torneo. stableford-points → higher_wins. gross/neto → lower_wins.
  const cbMode: CountbackMode = mode === 'stableford' ? 'higher_wins' : 'lower_wins'

  // El countback compara lo mismo que empató: puntos en stableford, golpes netos por hoyo en neto y brutos en gross.
  // El neto va hoyo a hoyo según el stroke index, igual que en equipos: decisión de producto (28-dic-2026). El otro
  // método, restar 1/2, 1/3 y 1/6 del hándicap a los últimos 9, 6 y 3, puede dar otro ganador (#1199).
  const cbPlayers: CountbackPlayer[] = sorted.map((s, idx) => ({
    id: String(idx),
    name: nameOf(s.entry, idx),
    // Sin puntos por hoyo (stablefordScores) el countback stableford queda sin
    // datos: se manda vacío y el grupo no se desempata (ver `sinDatosDeCountback`).
    // Antes caía a los golpes con 'higher_wins' y ganaba quien hizo MÁS golpes.
    scores: mode === 'stableford'
      ? (s.entry.stablefordScores ?? [])
      : ((mode === 'neto' ? s.entry.netScores : s.entry.scores) ?? []).map((v) => v ?? 0),
    primaryScore: primarioDe(s.entry),
  }))

  // holeCount = nº de hoyos de la ronda (9 o 18). Los builders rellenan `scores`
  // a `totalHoyos` con nulls, así que su largo es el nº de hoyos aunque haya
  // hoyos sin jugar. Necesario para que el countback de 9h use back-6/3/1 en vez
  // de caer al card-off desde el hoyo 1 (mismo motor hole-count-aware que equipos).
  const holeCount = entries.reduce((mx, e) => Math.max(mx, e.scores.length), 0) || 18

  // Countback SÓLO dentro de grupos de empatados con todas las tarjetas
  // terminadas. Si algún empatado sigue en cancha, el grupo conserva el orden
  // por hoyos jugados y NO se anota: un empate a mitad de vuelta es provisorio,
  // no un empate que haya que resolver. Antes se anotaba el field entero con
  // "(empate)" porque a mitad de torneo casi todos comparten score a par.
  const cbResults: CountbackResult[] = []
  // grupoDeScore[k] = nº del grupo de mismo score primario de cbResults[k]. Va en
  // la clave de empate en vez del score mismo: la clave viaja al visor y no debe
  // cargar un número que la vista no muestra (p. ej. el neto en la vista bruta).
  const grupoDeScore: number[] = []
  let grupo = 0
  let i = 0
  const fueraEn = (k: number) => soloGross(sorted[k].entry)
  while (i < cbPlayers.length) {
    let j = i + 1
    while (j < cbPlayers.length && fueraEn(j) === fueraEn(i) && cbPlayers[j].primaryScore === cbPlayers[i].primaryScore) j++
    for (let k = i; k < j; k++) grupoDeScore.push(grupo)
    grupo++

    const group = cbPlayers.slice(i, j)
    const todasTerminadas = group.every((g) => cardIsComplete(sorted[Number(g.id)].entry, holeCount))
    // Un hoyo sin neto entraría como 0 golpes y ganaría el tramo: en neto se exige la tarjeta neta completa.
    const sinDatosDeCountback = group.some((g) => g.scores.length === 0
      || (mode === 'neto' && hoyosConDato(sorted[Number(g.id)].entry.netScores) < holeCount))

    if (desempate === 'ultimos_hoyos' && !fueraEn(i) && group.length > 1 && todasTerminadas && !sinDatosDeCountback) {
      cbResults.push(...applyCountback(group, cbMode, holeCount))
    } else {
      cbResults.push(
        ...group.map((g) => ({
          id: g.id,
          name: g.name,
          primaryScore: g.primaryScore,
          resolvedByCountback: false,
          annotation: '',
          // Empate provisorio (alguien sigue en cancha) o el torneo no desempata: mismo subgrupo → "T".
          subgrupo: 0,
        })),
      )
    }
    i = j
  }

  const players: PlayerConHandicap[] = []
  const order: number[] = []
  cbResults.forEach((r, idx) => {
    const sortedIdx = parseInt(r.id)
    const { entry: e, originalIndex } = sorted[sortedIdx]
    const fuera = soloGross(e)
    const vsPar = fuera ? vsParFor(conSuGross(e), modoGross, parTotal) : vsParFor(e, mode, parTotal)
    const annotatedName = r.annotation ? `${nameOf(e, idx)} ${r.annotation}` : nameOf(e, idx)
    players.push({
      pos:     idx + 1,
      id:      e.id,
      name:    annotatedName,
      nombreBase: nameOf(e, idx),
      country: 'CL',
      cat:     e.cat ?? 'General',
      ...(e.sinIndice
        ? { sinIndice: true as const, hcp: null, hcpDisplay: null }
        : { hcp: e.handicap, hcpDisplay: e.hcpDisplay ?? e.handicap, netTotal: e.netTotal }),
      today:   vsPar,
      total:   vsPar,
      holes:   e.holesPlayed,
      grossTotal: e.grossTotal,
      ...(fuera ? {} : { stablefordTotal: e.stablefordTotal }),
      status:  e.status,
      scores:  e.scores,
      latestRound: e.latestRound,
      // Empate de golf: mismo score primario y, si el countback corrió, mismo
      // subgrupo. El orden por hoyos jugados / tarjeta detallada de arriba es
      // convención de board, no desempate: no separa. Sin hoyos, o sin hándicap en un ranking neto, no compite.
      claveEmpate: hasPlayData(e) && !fuera ? `${grupoDeScore[idx]}#${r.subgrupo}` : null,
    })
    order.push(originalIndex)
  })

  return { players, order }
}

/** `stablefordPorVista` desde los puntos por hoyo de cada vista (el total es su suma). */
export function puntosDeLasVistas(gross: number[], neto: number[]): Record<VistaDelBoard, PuntosDeLaVista> {
  const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  return { gross: { total: suma(gross), porHoyo: gross }, neto: { total: suma(neto), porHoyo: neto } }
}

/**
 * Los rankings de las dos vistas del board (Gross y Neto). Fuente única para los dos caminos del torneo
 * (`build-from-legacy`, `build-from-ronda-libre`): en un Stableford cada vista se clasifica por SUS puntos
 * (`stablefordPorVista`: sin hándicap y con hándicap), con countback por puntos; en el resto, por golpes contra el par.
 * Los índices de `order` apuntan a `entries` (se mapea sin reordenar).
 */
export function rankingsDeLasVistas(
  entries: LeaderboardEntry[],
  opts: RankEntriesOptions,
): Record<VistaDelBoard, RankedOutput> {
  if (opts.formatoJuego !== 'stableford') {
    return { gross: rankEntries(entries, 'gross', opts), neto: rankEntries(entries, 'neto', opts) }
  }
  const conPuntosDe = (vista: VistaDelBoard): LeaderboardEntry[] => entries.map((e) => {
    const puntos = e.stablefordPorVista?.[vista]
    return puntos ? { ...e, stablefordTotal: puntos.total, stablefordScores: puntos.porHoyo } : e
  })
  return {
    gross: rankEntries(conPuntosDe('gross'), 'stableford', opts),
    neto: rankEntries(conPuntosDe('neto'), 'stableford', { ...opts, puntosConHandicap: true }),
  }
}
