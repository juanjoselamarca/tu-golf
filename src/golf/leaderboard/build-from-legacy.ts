// src/golf/leaderboard/build-from-legacy.ts
//
// Construye los leaderboards desde el schema legacy `players` + `rounds` +
// `hole_scores`. Multi-round aware. Devuelve TRES rankings paralelos
// (gross, neto, primario por modo del torneo) + inputs GWI + mapping
// playerId→index del ranking primario (para mostrar grupos).

import { strokesRecibidosEnHoyo, puntosStablefordHoyo } from '@/golf/core/scoring'
import { normalizedStrokeIndexByHole, redondearHandicapWHS } from '@/golf/core/stroke-index'
import { esModoHcpWhs, resolveScoringCourseHcp } from '@/golf/core/compute-player-course-hcp'
import { hcpVisibleDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import { HCP_PCT_DEFAULT } from '@/golf/core/playing-handicap'
import { handicapQueJuega } from '@/golf/core/rules'
import { parDeLosHoyosJugados } from '@/golf/core/course-handicap'
import { activeRoundOf, esTarjetaCerrada } from '@/golf/tournament-rounds'
import { participaEnGwi, type JugadorGWIInput } from '@/golf/stats/gwi'
import type { PlayerConHandicap } from '@/lib/golf-data'
import type { DBPlayer } from '@/app/torneo/[slug]/types'
import type {
  CourseHole,
  LeaderboardEntry,
  RoundLeaderboardContext,
  TournamentLeaderboardContext,
} from './types'
import { rankEntries, rankingsDeLasVistas, type RankingMode } from './rank-entries'
import { compiteSoloEnGross, resolveLegacyPlayerName, parOfPlayedHoles } from './board-rules'

/**
 * Lo que el motor deriva de un contexto de ronda, calculado UNA vez por ronda
 * y no por jugador: par de la ronda, mapa de hoyos y SI normalizado.
 *
 * Existe porque un torneo multi-ronda puede jugar cada ronda en una cancha
 * distinta (decisión PM 25-sep-2026): el course handicap, el par y el stroke
 * index con los que se puntúa la ronda 2 son los de la cancha de la ronda 2.
 * Antes el motor asumía la cancha de la ronda 1 para todas.
 */
interface RoundEngine {
  ctx: RoundLeaderboardContext
  totalHoyos: number
  parTotal: number
  parDeLaRonda: number
  holeMap: Map<number, CourseHole>
  siAlloc: Record<number, number>
}

function roundEngine(ctx: RoundLeaderboardContext): RoundEngine {
  return {
    ctx,
    totalHoyos: ctx.totalHoyos,
    parTotal: ctx.parTotal,
    // El par que entra a la fórmula del course handicap es el de los hoyos que
    // se JUEGAN (`parDeLosHoyosJugados`), no el de la cancha: mezclar el CR de
    // 9h con el par de 18 da course handicaps negativos. Idéntico a scoring/page.tsx.
    parDeLaRonda: parDeLosHoyosJugados(ctx.courseHoles, ctx.totalHoyos),
    holeMap: new Map(ctx.courseHoles.map((h) => [h.numero, h])),
    // SI normalizado a permutación 1..N para alocar golpes (mismo motivo que
    // build-from-ronda-libre: SI 18h-impar en loop de 9h perdía golpes). No-op si
    // el SI ya es permutación válida. No cambia el SI que se MUESTRA.
    siAlloc: normalizedStrokeIndexByHole(ctx.courseHoles, ctx.totalHoyos),
  }
}

/**
 * Course handicap de un jugador PARA UNA RONDA: MISMA cuenta que la tarjeta en
 * cancha (`resolveScoringCourseHcp`, el gate por torneo).
 *
 * `strokesRecibidosEnHoyo` reparte un COURSE HANDICAP, no un índice. El scorer
 * del organizador ya le pasa el course handicap WHS del tee del jugador; este
 * board le pasaba el índice crudo, así que las dos pantallas del mismo torneo
 * mostraban netos distintos. En 18 hoyos sobre cancha estándar (slope 113,
 * CR ≈ par) la diferencia es ~0; en 9 hoyos el índice reparte el DOBLE de los
 * golpes que corresponden (WHS: el course handicap de 9h sale del índice/2).
 *
 * La categoría viaja entera: `default_tee_color` es el eslabón "category" del
 * fallback de tee, y con canchas distintas por ronda es el que resuelve el tee
 * por NOMBRE en la cancha de cada ronda.
 */
function courseHcpDeEnRonda(p: DBPlayer, eng: RoundEngine): number {
  const hcpCtx = eng.ctx.hcp ?? null
  return resolveScoringCourseHcp(
    hcpCtx?.mode ?? null,
    {
      handicap_at_registration: p.handicap_at_registration,
      tee_id: p.tee_id ?? null,
      categories: p.categories
        ? { default_tee_color: p.categories.default_tee_color ?? null, gender: p.categories.gender ?? null }
        : null,
      genero: p.genero ?? null,
    },
    { tees: hcpCtx?.tees ?? null, courses: hcpCtx?.course ?? null },
    hcpCtx?.courseTees ?? [],
    eng.parDeLaRonda,
    eng.totalHoyos,
    hcpCtx?.hcpPct ?? HCP_PCT_DEFAULT,
  )
}

/**
 * El HCP que se MUESTRA del jugador en la cancha de esa ronda: el hándicap de cancha, siempre entero (Juanjo, 1-ene:
 * «el hándicap nunca es con decimal, el índice sí»). Misma fuente que la lista de inscritos (`hcpVisibleDelInscrito`):
 * a 18 hoyos aunque la vuelta sea de 9, salvo las copas de 9, y al 100 %, sin el porcentaje del torneo. No reparte
 * golpes: eso es `courseHcpDeEnRonda`. Fuera de WHS lo inscrito ya es el hándicap de cancha: solo se redondea.
 * `null` = no tiene hándicap.
 */
function hcpVisibleEnRonda(p: DBPlayer, eng: RoundEngine): number | null {
  const inscrito = p.handicap_at_registration
  if (inscrito == null) return null
  const hcp = eng.ctx.hcp
  const visible = hcp && esModoHcpWhs(hcp.mode)
    ? hcpVisibleDelInscrito(
        inscrito,
        {
          tee_id: p.tee_id ?? null,
          categories: p.categories
            ? { default_tee_color: p.categories.default_tee_color ?? null, gender: p.categories.gender ?? null }
            : null,
          genero: p.genero ?? null,
        },
        {
          tees: hcp.tees,
          courses: hcp.course,
          escala: hcp.escala,
        },
        hcp.courseTees,
        // Si TODOS los hoyos son relleno a par 4 (`hoyosDeLaVuelta`), la cancha no tiene catálogo y manda el par de la
        // ficha, igual que en la lista de inscritos. Con catálogo van todos: quitar solo el relleno cambiaría el par.
        eng.ctx.courseHoles.some((h) => h.origen !== null) ? eng.ctx.courseHoles : [],
      )
    : null
  // Sin WHS, o sin cancha con qué medir: lo inscrito, entero. `+ 0` evita el «-0» de un plus cercano a cero.
  return visible ?? redondearHandicapWHS(inscrito) + 0
}

export interface LegacyLeaderboardOutput {
  players: PlayerConHandicap[]
  playersByGross: PlayerConHandicap[]
  playersByNeto: PlayerConHandicap[]
  gwiInputs: JugadorGWIInput[]
  /** dbPlayerId → index dentro de `players` (ranking primario). */
  playerIdToIndex: Record<string, number>
}

export function buildLeaderboardFromLegacy(
  dbPlayers: DBPlayer[],
  ctx: TournamentLeaderboardContext,
  tournamentTotalRounds: number,
): LegacyLeaderboardOutput {
  const { totalHoyos, parTotal, modoJuego, formatoJuego } = ctx
  // Los puntos del torneo (tabla propia o la oficial): del contexto BASE, nunca de la ronda — la tabla es del torneo.
  const tabla = ctx.tablaStableford
  const playerIdToIndex: Record<string, number> = {}

  if (dbPlayers.length === 0) {
    return {
      players: [],
      playersByGross: [],
      playersByNeto: [],
      gwiInputs: [],
      playerIdToIndex,
    }
  }

  const isMultiRound = tournamentTotalRounds > 1
  const withRounds = dbPlayers.filter((p) => p.rounds?.length > 0)

  // ── Contexto base (la ronda 1) + contexto propio de cada ronda que se juega
  // en otra cancha. Las rondas sin entrada en `ctx.rounds` usan el base. ──
  const base = roundEngine(ctx)
  const engineCache = new Map<number, RoundEngine>()
  const engineDeRonda = (roundNumber: number): RoundEngine => {
    const propio = ctx.rounds?.get(roundNumber)
    if (!propio) return base
    let eng = engineCache.get(roundNumber)
    if (!eng) {
      eng = roundEngine(propio)
      engineCache.set(roundNumber, eng)
    }
    return eng
  }
  const courseHcpDe = (p: DBPlayer): number => courseHcpDeEnRonda(p, base)
  /** null no es 0: sin hándicap compite solo en gross (`rankEntries`). */
  const sinIndice = (p: DBPlayer): boolean => p.handicap_at_registration == null

  // ── Entries crudos (multi-round aware). ──
  // Cada entry incluye también su dbPlayerId para reconstruir playerIdToIndex
  // sobre el ranking primario después de ordenar.
  interface LegacyEntryWithMeta extends LeaderboardEntry {
    dbPlayerId: string
    todayVsPar: number
  }

  const entries: LegacyEntryWithMeta[] = withRounds.map((p) => {
    const sortedRounds = [...(p.rounds || [])].sort((a, b) => (a.round_number ?? 1) - (b.round_number ?? 1))

    let cumulGross = 0, cumulNet = 0, cumulPoints = 0, totalHolesPlayed = 0
    // Puntos de las dos vistas del board (Stableford): sin hándicap y con el course handicap completo.
    let cumulPointsGross = 0, cumulPointsNeto = 0
    let cumulParPlayed = 0
    let todayNet = 0
    let latestScores = new Array(totalHoyos).fill(null) as (number | null)[]
    // El handicap y el motor de la ÚLTIMA ronda jugada: son los que acompañan
    // a `latestScores` (la tarjeta que se muestra) y a los puntos stableford
    // por hoyo de abajo.
    let latest = base
    let latestRoundNumber = 1
    let hcp = courseHcpDe(p)
    let allFinished = true

    for (const round of sortedRounds) {
      // Cada ronda se puntúa con la cancha en que SE JUEGA: su par, su SI, su
      // course handicap. En un torneo que repite cancha, `eng === base` siempre.
      const eng = engineDeRonda(round.round_number ?? 1)
      const { holeMap, siAlloc, totalHoyos, parTotal } = eng
      hcp = eng === latest ? hcp : courseHcpDeEnRonda(p, eng)
      latest = eng
      latestRoundNumber = round.round_number ?? 1

      const scores = new Array(totalHoyos).fill(null) as (number | null)[]
      ;(round.hole_scores || []).forEach((hs) => {
        if (hs.gross_score != null && hs.hole_number <= totalHoyos) scores[hs.hole_number - 1] = hs.gross_score
      })
      const playedHoles: number[] = []
      scores.forEach((s, i) => { if (s !== null) playedHoles.push(i + 1) })

      // Con detalle por hoyo el neto se DERIVA de los scores (mismo cálculo que
      // el scorer y que build-from-ronda-libre). No se confía en `total_net`
      // almacenado: es una columna denormalizada que escribe /api/game y que
      // queda en 0 si los scores entraron por cualquier otro camino — de ahí
      // salían los "líderes" a −72 que nadie había jugado.
      let roundGross: number, roundNet: number, roundPoints: number, roundPar: number
      let roundPointsGross: number, roundPointsNeto: number
      if (playedHoles.length > 0) {
        roundGross = 0; roundNet = 0; roundPoints = 0; roundPointsGross = 0; roundPointsNeto = 0
        for (const h of playedHoles) {
          const gross = scores[h - 1] as number
          const hole = holeMap.get(h)
          const si = siAlloc[h] ?? hole?.stroke_index ?? h
          roundGross += gross
          roundNet += gross - strokesRecibidosEnHoyo(hcp, si, totalHoyos)
          // Puntos: sólo los golpes que la modalidad pone en juego (gross → 0,
          // `handicapQueJuega`). El neto de arriba sigue con el course handicap
          // completo: es el tab "Neto", también en un torneo gross.
          if (hole) {
            roundPoints += puntosStablefordHoyo(gross, hole.par, handicapQueJuega(modoJuego, hcp), si, totalHoyos, tabla)
            roundPointsGross += puntosStablefordHoyo(gross, hole.par, 0, si, totalHoyos, tabla)
            roundPointsNeto += puntosStablefordHoyo(gross, hole.par, hcp, si, totalHoyos, tabla)
          }
        }
        roundPar = parOfPlayedHoles(eng.ctx.courseHoles, playedHoles)
      } else {
        // Ronda sin detalle por hoyo (sólo totales cargados): se usa lo
        // almacenado y se asume vuelta completa, tanto para la referencia de
        // par como para los hoyos jugados. Sin lo segundo el jugador quedaba en
        // `holesPlayed = 0` y todo el pipeline lo trataba como "sin datos": se
        // mostraba en "—" y caía al fondo del ranking teniendo tarjeta.
        roundGross = round.total_gross ?? 0
        roundPoints = round.total_points ?? 0
        // Sin detalle por hoyo no hay cómo repartir los golpes: las dos vistas usan los puntos guardados.
        roundPointsGross = roundPoints
        roundPointsNeto = roundPoints
        // `total_net` en 0 NO es "hizo 0 golpes netos": es la columna sin
        // escribir (19 de 77 rondas de prod están así). `??` no lo atrapa
        // porque 0 no es null, y con el neto en 0 el jugador salía a −72 y
        // lideraba el board neto.
        //
        // Se deriva del bruto MENOS su course handicap, no se iguala al bruto:
        // esta rama ya asume vuelta completa (`roundPar = parTotal`), así que el
        // jugador recibe exactamente sus golpes. Igualarlo al bruto sería tratar
        // a todos como handicap 0 — que castiga en silencio al de handicap alto
        // y, en un jugador PLUS, lo FAVORECE: por WHS Apéndice E el plus
        // DEVUELVE golpes (`strokesRecibidosEnHoyo` lo implementa), así que su
        // neto real es mayor que su bruto. Prod tiene un plus (−2.0 en
        // `gate-scorer-9h-individual`).
        roundNet = round.total_net && round.total_net > 0 ? round.total_net : roundGross - hcp
        roundPar = roundGross > 0 ? parTotal : 0
      }
      const roundHolesPlayed = playedHoles.length > 0
        ? playedHoles.length
        : (roundGross > 0 ? totalHoyos : 0)

      cumulGross += roundGross
      cumulNet += roundNet
      cumulPoints += roundPoints
      cumulPointsGross += roundPointsGross
      cumulPointsNeto += roundPointsNeto
      cumulParPlayed += roundPar
      totalHolesPlayed += roundHolesPlayed
      todayNet = roundPar > 0 ? roundNet - roundPar : 0

      if (!esTarjetaCerrada(round.status)) allFinished = false
      latestScores = scores
    }

    const roundsPlayed = sortedRounds.length
    // "A par" contra los hoyos jugados, no contra la vuelta entera.
    const netVsPar = totalHolesPlayed > 0 ? cumulNet - cumulParPlayed : 0

    // Puntos por hoyo de la tarjeta que se MUESTRA (la última ronda), con el
    // motor de ESA ronda: su par, su SI y su course handicap.
    const puntosPorHoyo = (hcpDeLosPuntos: number): number[] => Array.from({ length: latest.totalHoyos }, (_, i) => {
      const h = i + 1
      const gross = latestScores[i] ?? 0
      if (gross === 0) return 0
      const hole = latest.holeMap.get(h)
      if (!hole) return 0
      return puntosStablefordHoyo(gross, hole.par, hcpDeLosPuntos, (latest.siAlloc[hole.numero] ?? hole.stroke_index), latest.totalHoyos, tabla)
    })
    // Neto por hoyo de esa misma tarjeta, con el reparto que ya usó `roundNet`: es lo que compara el desempate neto.
    const netScores = latestScores.map((gross, i) => gross == null
      ? null
      : gross - strokesRecibidosEnHoyo(hcp, latest.siAlloc[i + 1] ?? latest.holeMap.get(i + 1)?.stroke_index ?? i + 1, latest.totalHoyos))
    const esStableford = formatoJuego === 'stableford'
    const stablefordScores: number[] = esStableford ? puntosPorHoyo(handicapQueJuega(modoJuego, hcp)) : []
    // El total de cada vista es el ACUMULADO de todas las rondas; el detalle por hoyo, el de la tarjeta que se muestra.
    const stablefordPorVista = esStableford
      ? { gross: { total: cumulPointsGross, porHoyo: puntosPorHoyo(0) }, neto: { total: cumulPointsNeto, porHoyo: puntosPorHoyo(hcp) } }
      : undefined

    return {
      id: p.id,
      name: resolveLegacyPlayerName(p),
      cat: p.categories?.name ? `Cat. ${p.categories.name}` : 'General',
      handicap: hcp,
      ...(sinIndice(p) ? { sinIndice: true } : {}),
      // Columna HCP: el hándicap de cancha, entero, en la cancha de la tarjeta que se muestra. No es el que reparte
      // golpes (`handicap`), que en 9 hoyos o con porcentaje es otro.
      hcpDisplay: hcpVisibleEnRonda(p, latest) ?? undefined,
      grossTotal: cumulGross,
      netTotal: cumulNet,
      stablefordTotal: cumulPoints,
      stablefordScores,
      ...(stablefordPorVista ? { stablefordPorVista } : {}),
      vsPar: netVsPar,
      parPlayed: cumulParPlayed,
      holesPlayed: totalHolesPlayed,
      roundsPlayed,
      scores: latestScores,
      netScores,
      latestRound: latestRoundNumber,
      status: (allFinished ? 'F' : 'live') as 'F' | 'live',
      dbPlayerId: p.id,
      todayVsPar: isMultiRound ? todayNet : netVsPar,
    }
  })

  const primaryMode: RankingMode = formatoJuego === 'stableford' ? 'stableford' : modoJuego
  const rankOpts = { parTotal, formatoJuego, desempate: ctx.desempate }
  const primaryOpts = { ...rankOpts, puntosConHandicap: modoJuego === 'neto' }

  // rankEntries devuelve { players, order } donde order[i] es el índice del
  // entry original cuyo Player quedó en posición final i (POST-countback).
  // Usamos `order` para mapear `todayVsPar` y `dbPlayerId` al orden final;
  // antes los mapeábamos pre-countback y los empates rompían el mapeo.
  const applyToday = (players: PlayerConHandicap[], order: number[]): PlayerConHandicap[] =>
    players.map((p, idx) => {
      const originalIdx = order[idx]
      const e = entries[originalIdx]
      return { ...p, today: e?.todayVsPar ?? p.today }
    })

  const primaryRanked = rankEntries(entries, primaryMode, primaryOpts)
  // Las vistas Gross/Neto: en un Stableford, por puntos (sin y con hándicap); si no, por golpes.
  const { gross: grossRanked, neto: netoRanked } = rankingsDeLasVistas(entries, rankOpts)

  const primaryPlayers = applyToday(primaryRanked.players, primaryRanked.order)
  const playersByGross = applyToday(grossRanked.players, grossRanked.order)
  const playersByNeto = applyToday(netoRanked.players, netoRanked.order)

  // playerIdToIndex sobre el ranking primario, usando el order FINAL.
  primaryRanked.order.forEach((originalIdx, finalIdx) => {
    const e = entries[originalIdx]
    if (e) playerIdToIndex[e.dbPlayerId] = finalIdx
  })

  // ── Jugadores sin ronda aún (inscritos, no empezaron). ──
  // Se agregan al final del ranking primario. NO van a gross/neto rankings
  // (no tienen datos), pero el playerIdToIndex sí los registra para que
  // los grupos puedan localizarlos.
  const noRound = dbPlayers.filter((p) => !p.rounds?.length)
  noRound.forEach((p, i) => {
    const playerIdx = primaryPlayers.length
    primaryPlayers.push({
      pos:     withRounds.length + i + 1,
      // Sin `id` la fila no matchea ningún filtro de /en-vivo (grupo, categoría,
      // "solo mi grupo") y todas comparten key="" en React.
      id:      p.id,
      name:    resolveLegacyPlayerName(p),
      country: 'CL',
      cat:     p.categories?.name ? `Cat. ${p.categories.name}` : 'General',
      ...(sinIndice(p)
        ? { sinIndice: true as const, hcp: null, hcpDisplay: null }
        : { hcp: courseHcpDe(p), hcpDisplay: hcpVisibleEnRonda(p, base) ?? undefined }),
      today:   0,
      total:   0,
      holes:   0,
      status:  'live',
      scores:  new Array(totalHoyos).fill(null),
      claveEmpate: null, // no empezó: sin posición
    })
    playerIdToIndex[p.id] = playerIdx
  })
  if (noRound.length > 0 && primaryPlayers.some(compiteSoloEnGross)) {
    // Quien solo compite en gross va al final de la tabla neta, también después de los que no han salido.
    const alFinal = (p: PlayerConHandicap) => Number(compiteSoloEnGross(p))
    primaryPlayers.sort((a, b) => alFinal(a) - alFinal(b))
    primaryPlayers.forEach((p, i) => {
      p.pos = i + 1
      playerIdToIndex[p.id as string] = i
    })
  }

  // ── GWI inputs (independientes del orden). ──
  const gwiInputs: JugadorGWIInput[] = dbPlayers
    .filter((p) => p.rounds?.length > 0 && participaEnGwi(p.handicap_at_registration, modoJuego))
    .map((p) => {
      // Los golpes se reparten con el COURSE handicap (igual que el board), pero el
      // GWI modela la varianza por ÍNDICE de skill — por eso `handicapIndex` abajo
      // conserva el índice crudo. Misma separación que en el camino de ronda libre.
      // La ronda ACTIVA del jugador (no `rounds[0]`, que es el orden de llegada
      // de PostgREST) y el motor de SU cancha: par, SI y course handicap.
      const ronda = activeRoundOf(p.rounds) ?? p.rounds[0]
      const eng = engineDeRonda(ronda.round_number ?? 1)
      const courseHcp = courseHcpDeEnRonda(p, eng)
      const holeScores = ronda.hole_scores ?? []
      let overUnderGross = 0, overUnderNeto = 0, totalSF = 0, hoyosComp = 0

      for (const hs of holeScores) {
        if (!hs.gross_score) continue
        const hole = eng.holeMap.get(hs.hole_number)
        if (!hole) continue
        const si = eng.siAlloc[hole.numero] ?? hole.stroke_index
        hoyosComp++
        overUnderGross += hs.gross_score - hole.par
        overUnderNeto  += (hs.gross_score - strokesRecibidosEnHoyo(courseHcp, si, eng.totalHoyos)) - hole.par
        totalSF        += puntosStablefordHoyo(hs.gross_score, hole.par, handicapQueJuega(modoJuego, courseHcp), si, eng.totalHoyos, tabla)
      }

      const currentScore = formatoJuego === 'stableford'
        ? totalSF
        : modoJuego === 'neto' ? overUnderNeto : overUnderGross

      return {
        id:                   p.id,
        nombre:               resolveLegacyPlayerName(p),
        handicapIndex:        p.handicap_at_registration,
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

  return {
    players: primaryPlayers,
    playersByGross,
    playersByNeto,
    gwiInputs,
    playerIdToIndex,
  }
}
