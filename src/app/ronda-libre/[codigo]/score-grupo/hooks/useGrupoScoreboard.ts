'use client'

import { useMemo } from 'react'
import { strokesRecibidosEnHoyo } from '@/golf/core/scoring'
import { normalizeStrokeIndexMap } from '@/golf/core/stroke-index'
import { hoyosPorMarcarAlFinalizar, scoreDelHoyo } from '@/golf/ronda-libre/tarjeta-historica'
import { matchQueMuestraLaHoja, type CierreDelCruce } from '@/golf/ronda-libre/cierre-del-cruce'
import { hoyosQueNadieJugoEnLaTimba, hoyosQueNoSeRellenan, hoyosQueQuedanSinJugarEnLaTimba } from '@/golf/ronda-libre/hoyos-sin-rellenar'
import { hoyoCerradoPorElGrupo } from '@/golf/ronda-libre/hoyos-cerrados-del-grupo'
import { golpesALaDiferenciaDelMasBajo, type MatchResult } from '@/golf/formats/match-play'
import { golpesDelMatchEnHoyo, matchDecidido } from '@/golf/ronda-libre/match-de-la-ronda'
import { hoyosAnotados, puedeFinalizar, totalesDeTarjeta, type TotalesDeTarjeta } from '@/golf/ronda-libre/progreso-de-ronda'
import { etiquetaDeModalidad } from '@/golf/ronda-libre/etiqueta-modalidad'
import { hoyosDeBolaCompartida, isSharedBallFormat, netoSeAplicaAlTotal, totalesBolaCompartida, type TotalesBolaCompartida } from '@/golf/formats'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { hoyosConX, type FueraPorJugador } from '@/golf/formats/skins/fuera-del-hoyo'
import type { FormatoJuego, HoleData, Jugador, ModoJuego, RondaLibre } from '@/types/ronda'
import { netoEnVivoDeLaTarjeta, type TorneoDeLaTarjetaParaNeto } from '@/golf/leaderboard/neto-en-vivo'

export interface GrupoScoreboard {
  totalHoles: number
  par: number
  holeData: HoleData
  modoJuego: ModoJuego
  formatoJuego: FormatoJuego
  modoLabel: string
  showNetStableford: boolean
  isMatchPlay: boolean
  /**
   * SI normalizado (permutación 1..totalHoles) SÓLO para alocar golpes en los
   * indicadores del scorer de equipo (dot del progress row, hint "GOLPES"): SI de
   * catálogo 18h-impar en 9h perdía golpes. El SI que se MUESTRA sigue siendo el de
   * catálogo (holeData.stroke_index). Misma fuente canónica que board/scorer/card.
   */
  siAllocByHole: Record<number, number>
  /**
   * HCP con el que se marcan los puntos de golpe. En Match Play Neto es la
   * DIFERENCIA NETA contra el de menor HCP (que juega scratch); en stroke
   * play / stableford cada jugador usa su HCP absoluto.
   */
  getDotHcp: (playerId: string) => number
  holesWithScores: (jugadorId: string) => number
  /** Hoyos anotados de la tarjeta que más lleva (THRU del header): jugador, o equipo en bola compartida. */
  maxThru: number
  canFinalize: boolean
  /** Hoyos distintos que el cierre marcará como par (`hoyosPorMarcarAlFinalizar`); en 0 no falta nada. */
  hoyosPorMarcar: number
  /**
   * Hoyos distintos que alguna tarjeta de esta pantalla todavía no tiene, se rellenen o no con par al cerrar. Decide
   * «Tarjeta completa»: un equipo sin par automático (sin reclamar, lo anota el creador) con hoyos vacíos no cuenta en
   * `hoyosPorMarcar`, pero la tarjeta no está completa. Sin equipos sin par automático coincide con `hoyosPorMarcar`.
   */
  hoyosSinAnotar: number
  /**
   * Cruce de una llave con el match sin terminar (`cruceDeLlaveSinTerminar`): el cierre no rellena nada y lo decide el
   * comité. La hoja de Finalizar lo dice en vez de «se marcan como par».
   */
  cruceSinTerminar: boolean
  /** Cruce sin terminar: «Quedó en el hoyo N» de la hoja (`CierreDelCruce.quedoEnElHoyo`). null fuera de ese caso. */
  cruceQuedoEnElHoyo: number | null
  /** El match que dice la hoja de Finalizar (`matchQueMuestraLaHoja`): en un cruce, el del cierre, con el par gris del último hoyo. */
  matchDeLaHoja: MatchResult | null
  /** Timba libre: hoyos que al cerrar quedan "no jugados" (`hoyosQueQuedanSinJugarEnLaTimba`); `[]` fuera de una Timba. */
  hoyosSinJugarTimba: number[]
  /** Timba libre: de `hoyosSinJugarTimba`, los que nadie anotó (no reparten puntos); `[]` fuera de una Timba. */
  hoyosNadieJugoTimba: number[]
  /** Timba libre: hoyo en pantalla y quienes quedan con par en él al cerrar; `null` si nadie (o fuera de una Timba). */
  parEnPantallaTimba: { hoyo: number; nombres: string[] } | null
  getPlayerTotal: (jugadorId: string) => TotalesDeTarjeta
  /** Best ball: punto de golpe (dot HCP) por jugador y SI por hoyo, lo que pinta `BestBallTeamCard`; null en otro formato. */
  bestBall: { playerDotHcps: Record<string, number>; strokeIndexByHole: Record<number, number> } | null
  /** Golpes que recibe el jugador en el hoyo actual. */
  strokesOnHole: (jugadorId: string) => number
  /** Golpes que recibe un jugador en un hoyo (en match play, los del motor). */
  strokesEnHoyo: (jugadorId: string, hoyo: number) => number
  /** Máximo de golpes recibidos en el hoyo actual (hint GOLPES): entre jugadores, o entre equipos en bola compartida. */
  maxStrokesOnHole: number
  /** Fila de progreso: el hoyo tiene score en todas las tarjetas que se anotan. */
  hoyoCompleto: (hoyo: number) => boolean
  /** Fila de progreso (punto dorado): alguna tarjeta recibe golpe en el hoyo (sólo donde se juega hoyo a hoyo). */
  hoyoConGolpe: (hoyo: number) => boolean
  /** ¿Se marcan golpes por hoyo (columna GOLPES GRUPO, puntos)? No con el neto al total (`netoSeAplicaAlTotal`). */
  muestraGolpesPorHoyo: boolean
  /** Scramble / foursome: totales del equipo con el motor del board (#602). */
  totalesDeEquipo: (equipoId: string) => TotalesBolaCompartida | null
}

type EquipoDeBolaCompartida = { id: string; nombre: string; scores: Record<string, number>; handicap_equipo: number | null; handicap_equipo_juego: number | null }

/**
 * Cálculos derivados del scorer de GRUPO (puros, memoizados). Totales y
 * progreso salen de `progreso-de-ronda` (fuente única compartida con el
 * scorer individual) sobre los hoyos DE LA RONDA.
 *
 * Scramble / foursome (#602): se anota UNA tarjeta por equipo y juega el handicap
 * del EQUIPO, así que THRU, hoyos faltantes, GOLPES y la fila de progreso salen de
 * los equipos (`totalesBolaCompartida`, el motor del board), no de las tarjetas
 * individuales, que en esos formatos están vacías.
 */
export function useGrupoScoreboard(input: {
  ronda: Pick<RondaLibre, 'holes' | 'modo_juego' | 'formato_juego' | 'hcp_pct'> | null
  jugadores: Jugador[]
  scores: Record<string, Record<number, number>>
  parMap: Record<number, number>
  holeDataMap: Record<number, HoleData>
  playerHcp: Record<string, number>
  /** Equipos de la ronda (`[]` en formatos individuales). */
  equipos: readonly EquipoDeBolaCompartida[]
  ordenHoyos: readonly number[]
  currentHole: number
  isLastHole: boolean
  /** Match play: define los hoyos que cada tarjeta no tiene que anotar. */
  matchResult: MatchResult | null
  /** Timba libre: retiros (`VistaDelJuego.retiros`); sus hoyos no se cuentan como "se marcan con par". */
  retiros?: Readonly<Record<string, number>>
  /**
   * Un celular por equipo: los equipos a los que el cierre NO les pone par (`equiposSinParAutomatico`, de otro
   * celular o sin reclamar). No cuentan en `hoyosPorMarcar`: con hoyos vacíos bloquean el cierre, no se marcan.
   */
  sinParAutomatico?: ReadonlyArray<{ id: string }>
  /** Bola compartida en torneo: parejas retiradas (WD, `useRetirosDelScorer`). No esperan golpes: ni el ✓ del hoyo ni
   *  «hoyos sin anotar» las cuentan. */
  equiposRetirados?: Readonly<Record<string, number>>
  /** Skins: hoyos con X de cada tarjeta. Cuentan como anotados (sin golpes): ni se rellenan con par ni faltan. */
  fuera?: FueraPorJugador
  /**
   * Tarjeta de torneo (`fetchTorneoDeLaTarjetaDelScorer`): una copa de 9 en juego muestra el neto en vivo, como el
   * board.
   */
  torneo?: TorneoDeLaTarjetaParaNeto | null
  /** Tarjeta de un cruce de llave: cómo queda al cerrar (`useCierreDelCruce`, lo mismo que el cierre y el freno). */
  cruce?: CierreDelCruce | null
}): GrupoScoreboard {
  const { ronda, jugadores, scores, parMap, holeDataMap, playerHcp, equipos, ordenHoyos, currentHole, isLastHole, matchResult, retiros, sinParAutomatico, equiposRetirados, fuera } = input
  // El MISMO predicado que el board del torneo (`armarEquiposDelBoard`): la tarjeta y la tabla dicen el mismo neto.
  const netoEnVivo = netoEnVivoDeLaTarjeta(input.torneo, ronda?.modo_juego)
  const cruce = input.cruce ?? null
  const holes = ronda?.holes
  const modo = ronda?.modo_juego
  const formato = ronda?.formato_juego
  const hcpPct = ronda?.hcp_pct

  return useMemo<GrupoScoreboard>(() => {
    const totalHoles = holes ?? ordenHoyos.length
    const par = parMap[currentHole] ?? 4
    const holeData = holeDataMap[currentHole] ?? { numero: currentHole, par, stroke_index: currentHole, yardaje: null }
    const siAllocByHole: Record<number, number> = normalizeStrokeIndexMap(
      Object.fromEntries(ordenHoyos.map(h => [h, holeDataMap[h]?.stroke_index ?? h])),
      totalHoles,
      ordenHoyos,
    )
    const modoJuego = (modo || 'gross') as ModoJuego
    const formatoJuego = (formato || 'stroke_play') as FormatoJuego
    const modoLabel = etiquetaDeModalidad(modoJuego, formatoJuego, hcpPct)
    const showNetStableford = modoJuego !== 'gross'
    const muestraGolpesPorHoyo = showNetStableford && !netoSeAplicaAlTotal(formatoJuego, modoJuego)
    const isMatchPlay = formatoJuego === 'match_play'

    // Match play: la diferencia del motor (`golpesALaDiferenciaDelMasBajo`, la misma de
    // `calcularMatchPlay`), no una cuenta propia.
    const golpesDelMatch = isMatchPlay ? golpesALaDiferenciaDelMasBajo(jugadores.map(p => playerHcp[p.id] ?? 0)) : null
    const getDotHcp = (playerId: string): number => {
      if (!golpesDelMatch) return playerHcp[playerId] ?? 0
      const i = jugadores.findIndex(p => p.id === playerId)
      return i >= 0 ? golpesDelMatch[i] : 0
    }

    // Skins: un hoyo con X está anotado (sin golpes). Golpes y X nunca comparten hoyo.
    const holesWithScores = (jId: string) => hoyosAnotados(scores[jId], ordenHoyos) + hoyosConX(fuera?.[jId], ordenHoyos).length
    const getPlayerTotal = (jId: string) => totalesDeTarjeta(scores[jId], ordenHoyos, parMap)
    // Match play: el punto de golpe sale del MOTOR (`golpesDelMatchEnHoyo`: diferencia al 100 % repartida por la
    // tabla de SI del match, LB-2/LB-22), igual que el scorer individual; nunca una cuenta propia.
    const strokesEnHoyo = (jId: string, h: number) => matchResult
      ? (golpesDelMatchEnHoyo(matchResult, jugadores, jId, h) ?? 0)
      : strokesRecibidosEnHoyo(getDotHcp(jId), siAllocByHole[h] ?? h, totalHoles)
    const strokesOnHole = (jId: string) => matchResult
      ? strokesEnHoyo(jId, currentHole)
      : strokesRecibidosEnHoyo(getDotHcp(jId), siAllocByHole[currentHole] ?? holeData.stroke_index, totalHoles)

    // Tarjetas que se anotan: una por equipo en bola compartida, una por jugador en el resto.
    const bolaCompartida = isSharedBallFormat(formatoJuego)
    const totalesPorEquipo = new Map<string, TotalesBolaCompartida>()
    if (bolaCompartida) {
      const hoyos = hoyosDeBolaCompartida(ordenHoyos, parMap, holeDataMap)
      const formatoEquipo = formatoJuego === 'foursome' ? 'foursome' : 'scramble'
      for (const e of equipos) totalesPorEquipo.set(e.id, totalesBolaCompartida(formatoEquipo, e, hoyos, netoEnVivo))
    }
    const tarjetas: Array<{ scores: Record<string | number, number> | undefined; anotados: number; golpesEnHoyo: (h: number) => number }> = bolaCompartida
      ? equipos.map(e => ({ scores: e.scores, anotados: hoyosAnotados(e.scores, ordenHoyos), golpesEnHoyo: (h: number) => totalesPorEquipo.get(e.id)?.golpesPorHoyo[h] ?? 0 }))
      : jugadores.map(j => ({ scores: scores[j.id], anotados: holesWithScores(j.id), golpesEnHoyo: (h: number) => strokesEnHoyo(j.id, h) }))

    const maxThru = Math.max(...tarjetas.map(t => t.anotados), 0)
    // Match play decidido (4&3): se cierra sin pasar por los hoyos que no se juegan.
    const canFinalize = puedeFinalizar(maxThru, isLastHole, matchDecidido(matchResult))
    // Timba libre y Skins: al cerrar, un hoyo vacío es «no jugado», no un par inventado (en un juego con plata, un par
    // inventado decide un hoyo). Solo el hoyo en pantalla se rellena si alguien ya lo anotó. Skins: spec «Pozo y
    // liquidación», un hoyo sin anotar al cierre no se liquida solo.
    const esTimba = esJuegoConPlata(formatoJuego)
    // Las mismas entradas que el cierre (`useFinalizeGrupo`), con `esCruceDeLlave`: la hoja promete lo que se hará.
    const noRellenarDe = (jugadorId: string, conLaLlave: boolean) => hoyosQueNoSeRellenan({
      matchResult, jugadores, jugadorId, retiros, ordenHoyos, esTimba, hoyoEnPantalla: currentHole, scores, fuera, cruce: conLaLlave ? cruce : null,
    })
    const tarjetasConRelleno = jugadores.map(j => ({ jugador: j, scores: scores[j.id], noRellenar: noRellenarDe(j.id, true) }))
    const cruceSinTerminar = !bolaCompartida && cruce?.sinTerminar === true
    const cruceQuedoEnElHoyo = cruceSinTerminar ? (cruce?.quedoEnElHoyo ?? null) : null
    const matchDeLaHoja = matchQueMuestraLaHoja(bolaCompartida ? null : cruce, matchResult)
    // Bola compartida: solo cuentan los equipos a los que el cierre les pone par (la hoja promete lo que se hará). Un
    // equipo sin par automático no se rellena en ningún hoyo; sin equipos cargados siguen faltando todos.
    const sinPar = new Set((sinParAutomatico ?? []).map(e => e.id))
    const tarjetasDeEquipo = equipos.map(e => ({ scores: e.scores, noRellenar: sinPar.has(e.id) ? ordenHoyos : undefined }))
    const hoyosPorMarcar = hoyosPorMarcarAlFinalizar(bolaCompartida ? tarjetasDeEquipo : tarjetasConRelleno, ordenHoyos).length
    // La pareja retirada ya no juega: sus hoyos vacíos no son «sin anotar» ni le quitan el ✓ al hoyo.
    const equiposEnJuego = equiposRetirados ? equipos.filter(e => equiposRetirados[e.id] == null) : equipos
    // Un cruce sin terminar no rellena nada (0 por marcar), pero sus hoyos vacíos siguen sin anotar: no es «Tarjeta completa».
    const hoyosSinAnotar = bolaCompartida
      ? hoyosPorMarcarAlFinalizar(equiposEnJuego.map(e => ({ scores: e.scores })), ordenHoyos).length
      : cruceSinTerminar
        ? hoyosPorMarcarAlFinalizar(jugadores.map(j => ({ scores: scores[j.id], noRellenar: noRellenarDe(j.id, false) })), ordenHoyos).length
        : hoyosPorMarcar
    const entradaTimba = { jugadores, scores, retiros, ordenHoyos, hoyoEnPantalla: currentHole, fuera }
    const hoyosSinJugarTimba = esTimba ? hoyosQueQuedanSinJugarEnLaTimba(entradaTimba) : []
    const hoyosNadieJugoTimba = esTimba ? hoyosQueNadieJugoEnLaTimba(entradaTimba) : []
    // Timba: quienes reciben el par gris del hoyo en pantalla al cerrar (las mismas tarjetas que rellena el cierre).
    const nombresConPar = esTimba
      ? tarjetasConRelleno
        .filter(t => !t.noRellenar.includes(currentHole) && scoreDelHoyo(t.scores ?? {}, currentHole) === undefined)
        .map(t => t.jugador.nombre)
      : []
    const parEnPantallaTimba = nombresConPar.length > 0 ? { hoyo: currentHole, nombres: nombresConPar } : null
    // Timba libre y Skins (`esJuegoConPlata`): su neto es propio (golpes desde el más bajo); los golpes recibidos
    // genéricos, del hándicap absoluto, serían otros. Los de la Timba viajan en GET /juego (spec, "Para el PR C").
    const netoPropio = esJuegoConPlata(formatoJuego)
    const maxStrokesOnHole = netoPropio ? 0 : Math.max(...tarjetas.map(t => t.golpesEnHoyo(currentHole)), 0)
    // Con un retirado (Timba o WD de torneo), sus hoyos desde el retiro no esperan golpes: el ✓ no depende de él.
    const hoyoCompleto = (h: number) => tarjetas.length > 0
      && hoyoCerradoPorElGrupo({ formato: formatoJuego, ordenHoyos, jugadores, scores, equipos, retiros, equiposRetirados, fuera }, h)
    const hoyoConGolpe = (h: number) => !netoPropio && muestraGolpesPorHoyo && tarjetas.some(t => t.golpesEnHoyo(h) > 0)
    const totalesDeEquipo = (id: string) => totalesPorEquipo.get(id) ?? null
    const bestBall = formatoJuego === 'best_ball'
      ? {
        playerDotHcps: Object.fromEntries(jugadores.map(j => [j.id, getDotHcp(j.id)])),
        strokeIndexByHole: Object.fromEntries(ordenHoyos.map(h => [h, holeDataMap[h]?.stroke_index ?? h])) as Record<number, number>,
      }
      : null

    return {
      totalHoles, par, holeData, modoJuego, formatoJuego, modoLabel, showNetStableford, isMatchPlay,
      siAllocByHole, getDotHcp, holesWithScores, maxThru, canFinalize, hoyosPorMarcar, hoyosSinAnotar, cruceSinTerminar, cruceQuedoEnElHoyo, matchDeLaHoja, hoyosSinJugarTimba, hoyosNadieJugoTimba, parEnPantallaTimba, getPlayerTotal, bestBall,
      strokesOnHole, strokesEnHoyo, maxStrokesOnHole, hoyoCompleto, hoyoConGolpe, muestraGolpesPorHoyo, totalesDeEquipo,
    }
  }, [holes, modo, formato, hcpPct, jugadores, scores, parMap, holeDataMap, playerHcp, equipos, ordenHoyos, currentHole, isLastHole, matchResult, retiros, sinParAutomatico, equiposRetirados, fuera, netoEnVivo, cruce])
}
