// src/lib/torneo/datos-de-ejemplo.ts
//
// Los datos de la hoja «Ver ejemplo» de crear torneo (diseño v4): 12 «Jugador N» en una cancha de ejemplo de 18
// hoyos, en los MISMOS tipos que lee el leaderboard real (`LivePlayer`, `LiveTeam`, `LiveMatch`, `CopaEnVivo`). Nada
// se inventa a mano: cada número sale del motor (`calcularStableford`, `calcularMatchPlay`, `calcularCopaMatchPlay`,
// hándicap de equipo), así que el neto cuadra con el gross menos los golpes y el marcador con los hoyos.
// Puro y determinista: sin fetch, sin fecha, sin azar.

import type { LiveMatch, LivePlayer, LiveTeam } from '@/app/torneo/[slug]/en-vivo/types'
import type { Desempate } from '@/golf/core/desempate'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import type { ScoringMode } from '@/lib/draft/types'
import { calcularStableford, strokesRecibidosEnHoyo, type TablaStableford } from '@/golf/core/stableford-score'
import { calcularDiferenciaHandicap, calcularMatchPlay, strokesMatchPlayEnHoyo, type MatchResult } from '@/golf/formats/match-play'
import { calcularCopaMatchPlay, marcadorDelMatch, puntosDeMatchDeCopa, type LadoDeCopa, type MatchDeCopa } from '@/golf/formats/copa-match-play'
import { handicapEquipoFoursome, handicapEquipoScramble } from '@/golf/formats/team-handicap'
import { armarLlave, filasDeLaLlave } from '@/golf/torneo/llave'
import { llaveEnVivoDesdeLosCruces, type LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import { hoyosDelMatchEnVivo } from '@/lib/data/tournaments/match-en-vivo'

export const HOYOS_DEL_EJEMPLO = 18

/** Cancha de ejemplo: par 72, stroke index como permutación 1..18. */
const PARES = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 5, 4, 4, 3, 4, 5, 4] as const
const SI = [7, 3, 15, 11, 1, 9, 17, 5, 13, 8, 16, 12, 2, 6, 18, 4, 14, 10] as const
const HOYOS = PARES.map((par, i) => ({ numero: i + 1, par, stroke_index: SI[i] }))
const PAR_TOTAL = PARES.reduce((a, b) => a + b, 0)

/** Índice de cada «Jugador N» (N = posición + 1). Su course handicap de ejemplo es el índice redondeado. */
const INDICES = [3.2, 6.1, 8.4, 9.7, 11.3, 12.8, 14.0, 15.6, 17.2, 18.9, 20.5, 23.1] as const
const ch = (i: number) => Math.round(INDICES[i])
export const nombreDeEjemplo = (i: number) => `Jugador ${i + 1}`

/**
 * Lo que el jugador hace contra su neto par en cada hoyo (−1 birdie neto … +2 doble neto). Patrones fijos y
 * distintos por jugador: una ronda creíble, sin azar.
 */
const PATRONES: ReadonlyArray<readonly number[]> = [
  [0, 1, 0, -1, 0, 0, 1, 0, 0, 0, -1, 0, 1, 0, 0, 0, 1, 0],
  [0, 0, 1, 0, 0, -1, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0],
  [1, 0, 0, 0, 1, 0, 0, 0, -1, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0, -1, 0, 0, 0, 0, 0, -1, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0],
  [1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
  [0, 0, 0, 1, 0, 0, -1, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0],
  [0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0],
  [2, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1],
  [0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, -1, 0, 0, 0, 1, 0, 0],
  [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0],
  [0, 0, -1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, -1, 0, 1, 0],
  [1, 0, 1, 0, 2, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1],
]

const golpesEnHoyo = (i: number, h: number) => strokesRecibidosEnHoyo(ch(i), SI[h], HOYOS_DEL_EJEMPLO)
const grossDe = (i: number): number[] => PARES.map((par, h) => par + golpesEnHoyo(i, h) + PATRONES[i][h])
const porNumero = (scores: readonly number[]) => Object.fromEntries(scores.map((s, h) => [String(h + 1), s]))
const suma = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)

// ─── Individual (stroke play, stableford) ───────────────────────────────────────────────────────────────

/** `tabla`: la del borrador (puntos propios); sin ella, la oficial. */
export function jugadoresDeEjemplo(format: 'stroke_play' | 'stableford', modo: ScoringMode, desempate: Desempate, tabla?: TablaStableford): LivePlayer[] {
  const filas = INDICES.map((_, i) => {
    const gross = grossDe(i)
    const grossTotal = suma(gross)
    const netTotal = grossTotal - ch(i)
    const puntos = calcularStableford({
      scores: porNumero(gross),
      roundHoles: HOYOS_DEL_EJEMPLO,
      parMap: Object.fromEntries(HOYOS.map((h) => [h.numero, h.par])),
      strokeIndexMap: Object.fromEntries(HOYOS.map((h) => [h.numero, h.stroke_index])),
      // Stableford gross: sin golpes recibidos.
      courseHandicap: modo === 'neto' ? ch(i) : 0,
      tabla,
    }).puntosTotales
    const fila: LivePlayer = {
      id: `ejemplo-${i + 1}`,
      name: nombreDeEjemplo(i),
      // Columna HCP: el hándicap de cancha, entero.
      handicap_index: ch(i),
      scores_per_hole: gross,
      gross_total: grossTotal,
      ...(modo === 'neto' ? { net_total: netTotal } : {}),
      ...(format === 'stableford' ? { points_total: puntos } : {}),
      vs_par: (modo === 'neto' ? netTotal : grossTotal) - PAR_TOTAL,
      thru: HOYOS_DEL_EJEMPLO,
    }
    return fila
  })
  // El orden del motor: más puntos en Stableford; menos golpes en Stroke Play. Empate → el de menor índice, un orden estable.
  const ordenados = [...filas].sort((a, b) =>
    format === 'stableford' ? (b.points_total ?? 0) - (a.points_total ?? 0) || a.vs_par - b.vs_par : a.vs_par - b.vs_par,
  )
  return conClaveDeEmpate(ordenados, (p) => (format === 'stableford' ? p.points_total ?? 0 : p.vs_par), desempate)
}

/**
 * La clave del motor («grupo#subgrupo», `rank-entries`) sobre filas ya ordenadas: con «Queda empate» los del mismo
 * resultado la comparten (T2); si el torneo desempata, cada uno la suya, en el orden en que vienen.
 */
function conClaveDeEmpate<T extends { clave_empate?: string | null }>(filas: readonly T[], score: (f: T) => number, desempate: Desempate): T[] {
  return filas.map((f, pos) => ({
    ...f,
    clave_empate: `ejemplo-${filas.findIndex((o) => score(o) === score(f))}#${desempate === 'empate' ? 0 : pos}`,
  }))
}

// ─── Equipos de dos (best ball, scramble, foursome) ─────────────────────────────────────────────────────

/**
 * Birdies netos que la pareja k del scramble suma sobre su mejor bola, en sus primeros hoyos a neto par. Con esto los
 * netos quedan entre −2 y −8, sin empate en la punta (un scramble real anda por ahí; con «un golpe mejor por hoyo»
 * saturaba en −18 con empates arriba: revisión Fable del PR 5).
 */
const BIRDIES_DE_SCRAMBLE = [4, 5, 3, 1, 5, 1] as const

function deltaDeScramble(k: number, i: number, j: number): number[] {
  let quedan: number = BIRDIES_DE_SCRAMBLE[k]
  return PARES.map((_, h) => {
    const mejor = Math.min(PATRONES[i][h], PATRONES[j][h])
    if (mejor === 0 && quedan > 0) { quedan--; return -1 }
    return mejor
  })
}

export function equiposDeEjemplo(format: 'best_ball' | 'scramble' | 'foursome', modo: ScoringMode, desempate: Desempate): LiveTeam[] {
  const equipos = Array.from({ length: 6 }, (_, k) => {
    const [i, j] = [k, 11 - k] // un bajo con un alto: parejas parejas
    const jugadores = [i, j]
    const players = jugadores.map((x) => ({ ...jugadoresDeEjemplo('stroke_play', modo, 'empate').find((p) => p.id === `ejemplo-${x + 1}`)!, category_name: undefined }))
    let grossPorHoyo: number[]
    let golpes: number[]
    let hcpEquipo: number | null | undefined
    if (format === 'best_ball') {
      // Vale la mejor bola NETA del hoyo; su gross es el de esa bola.
      const [gi, gj] = [grossDe(i), grossDe(j)]
      const cuenta = PARES.map((_, h) => {
        const ni = gi[h] - (modo === 'neto' ? golpesEnHoyo(i, h) : 0)
        const nj = gj[h] - (modo === 'neto' ? golpesEnHoyo(j, h) : 0)
        return ni <= nj ? { gross: gi[h], golpes: gi[h] - ni } : { gross: gj[h], golpes: gj[h] - nj }
      })
      grossPorHoyo = cuenta.map((c) => c.gross)
      golpes = cuenta.map((c) => c.golpes)
      hcpEquipo = undefined
    } else {
      // Una bola por equipo: el hándicap del equipo es el oficial del formato (motor) y se reparte por SI.
      const hcp = (format === 'scramble' ? handicapEquipoScramble : handicapEquipoFoursome)(jugadores.map(ch)) ?? 0
      golpes = PARES.map((_, h) => (modo === 'neto' ? strokesRecibidosEnHoyo(hcp, SI[h], HOYOS_DEL_EJEMPLO) : 0))
      // Contra su neto par: el scramble juega la mejor bola de los dos más unos birdies netos de equipo
      // (`BIRDIES_DE_SCRAMBLE`); el foursome (golpes alternados), como la peor.
      const delta = format === 'scramble' ? deltaDeScramble(k, i, j) : PARES.map((_, h) => Math.max(PATRONES[i][h], PATRONES[j][h]))
      grossPorHoyo = PARES.map((par, h) => par + golpes[h] + delta[h])
      hcpEquipo = modo === 'neto' ? hcp : undefined
    }
    const grossVsPar = suma(grossPorHoyo) - PAR_TOTAL
    const golpesJugados = suma(golpes)
    const vsPar = modo === 'neto' ? grossVsPar - golpesJugados : grossVsPar
    const equipo: LiveTeam = {
      id: `ejemplo-equipo-${k + 1}`,
      name: `${nombreDeEjemplo(i)} · ${nombreDeEjemplo(j)}`,
      players,
      team_scores_per_hole: grossPorHoyo,
      team_total: modo === 'neto' ? suma(grossPorHoyo) - golpesJugados : suma(grossPorHoyo),
      vs_par: vsPar,
      thru: HOYOS_DEL_EJEMPLO,
      modo,
      gross_total: suma(grossPorHoyo),
      gross_vs_par: grossVsPar,
      ...(modo === 'neto' ? { golpes_jugados: golpesJugados, ...(hcpEquipo !== undefined ? { hcp_equipo: hcpEquipo } : {}) } : {}),
      hoyos: HOYOS.map((h, x) => ({ numero: h.numero, par: h.par, gross: grossPorHoyo[x] })),
    }
    return equipo
  })
  return conClaveDeEmpate([...equipos].sort((a, b) => a.vs_par - b.vs_par), (t) => t.vs_par, desempate)
}

// ─── Match play ─────────────────────────────────────────────────────────────────────────────────────────

/** Quién gana cada hoyo del match: a, b o h (empatado). */
type Hoyo = 'a' | 'b' | 'h'
const MATCH = (ganaA: number[], ganaB: number[]): Hoyo[] =>
  PARES.map((_, h) => (ganaA.includes(h + 1) ? 'a' : ganaB.includes(h + 1) ? 'b' : 'h'))

/** Los 6 matches del mockup aprobado: 2&1, AS, 3&2, 1 UP, 2&1, 2&1 → 3½ a 2½ de 6. */
const MATCHES_DEL_EJEMPLO: ReadonlyArray<Hoyo[]> = [
  MATCH([1, 5], []),
  MATCH([3, 12], [8, 15]),
  MATCH([], [2, 6, 10]),
  MATCH([4], []),
  MATCH([], [7, 11]),
  MATCH([9, 14], []),
]

function resultadoDelMatch(m: number, modo: ScoringMode): MatchResult {
  const [i, j] = [2 * m, 2 * m + 1]
  const [difA, difB] = modo === 'neto' ? calcularDiferenciaHandicap(ch(i), ch(j)) : [0, 0]
  const recibe = (dif: number, h: number) => strokesMatchPlayEnHoyo(dif, SI[h], HOYOS_DEL_EJEMPLO)
  const quien = MATCHES_DEL_EJEMPLO[m]
  // Neto par para quien gana o empata el hoyo; neto bogey para quien lo pierde.
  const grossA = PARES.map((par, h) => par + recibe(difA, h) + (quien[h] === 'b' ? 1 : 0))
  const grossB = PARES.map((par, h) => par + recibe(difB, h) + (quien[h] === 'a' ? 1 : 0))
  return calcularMatchPlay(porNumero(grossA), porNumero(grossB), HOYOS, {
    courseHandicapA: ch(i), courseHandicapB: ch(j), totalHoles: HOYOS_DEL_EJEMPLO, modo,
  })
}

/**
 * La copa de ejemplo. Con dos equipos, el marcador; sin ellos («Uno contra uno»), los mismos matches sueltos, como
 * los pinta el en vivo a un match play sin dos categorías. El jugador impar es del primer equipo de la lista.
 */
export function copaDeEjemplo(modo: ScoringMode, equipos: readonly [string, string] | null): CopaEnVivo {
  const ladoDelPrimero: LadoDeCopa = equipos && equipos[0].localeCompare(equipos[1], 'es') > 0 ? 'B' : 'A'
  const otro: LadoDeCopa = ladoDelPrimero === 'A' ? 'B' : 'A'
  const resultados = MATCHES_DEL_EJEMPLO.map((_, m) => resultadoDelMatch(m, modo))
  const deCopa: MatchDeCopa[] = resultados.map((r, m) => ({ id: `ejemplo-match-${m + 1}`, ladoDeA: ladoDelPrimero, resultado: r, tarjetaCerrada: true }))
  const matches: MatchEnVivo[] = resultados.map((r, m) => ({
    id: `ejemplo-match-${m + 1}`,
    grupo: `Match ${m + 1}`,
    a: { nombre: nombreDeEjemplo(2 * m), lado: equipos ? ladoDelPrimero : null },
    b: { nombre: nombreDeEjemplo(2 * m + 1), lado: equipos ? otro : null },
    estado: puntosDeMatchDeCopa(deCopa[m]).estado,
    ...marcadorDelMatch(r),
    jugados: r.holesPlayed,
    hoyos: hoyosDelMatchEnVivo(r.holes),
    valor: 1,
  }))
  if (!equipos) return { lados: null, marcador: null, sinMarcador: [], matches }
  const lados = {
    [ladoDelPrimero]: { id: 'ejemplo-equipo-1', nombre: equipos[0] },
    [otro]: { id: 'ejemplo-equipo-2', nombre: equipos[1] },
  } as CopaEnVivo['lados']
  return { lados, marcador: calcularCopaMatchPlay(deCopa), sinMarcador: [], matches }
}

/**
 * La llave de ejemplo: los 12 «Jugador N» sembrados por índice (el 1 es el de menor índice) en el cuadro de 16 que
 * arma `armarLlave` (los 4 mejores pasan con bye), como queda al iniciar el torneo: ningún match jugado todavía.
 * Sin resultados inventados: lo único decidido son los byes. La misma forma que lee la vista del en vivo
 * (`TorneoEnVivo.llave`, armada por `llaveEnVivoDesdeLosCruces`).
 */
export function llaveDeEjemplo(): LlaveEnVivo {
  const ids = INDICES.map((_, i) => `ejemplo-${i + 1}`)
  const cruces = filasDeLaLlave(armarLlave(ids)).map((f) => ({ ...f, id: `ejemplo-cruce-${f.ronda}-${f.posicion}`, resultado: null, groupId: null }))
  const nombres = new Map(ids.map((id, i) => [id, nombreDeEjemplo(i)]))
  return llaveEnVivoDesdeLosCruces({ cruces, nombres, matches: new Map(), conDetalle: true })
}

/** Los mismos matches en la forma del match play legacy (`MatchPlayHeadToHead`). */
export function matchesDeEjemplo(modo: ScoringMode): LiveMatch[] {
  const individual = jugadoresDeEjemplo('stroke_play', modo, 'empate')
  const jugador = (i: number) => individual.find((p) => p.id === `ejemplo-${i + 1}`)!
  return MATCHES_DEL_EJEMPLO.map((_, m) => {
    const r = resultadoDelMatch(m, modo)
    return {
      id: `ejemplo-match-${m + 1}`,
      player_a: jugador(2 * m),
      player_b: jugador(2 * m + 1),
      status: 'completed' as const,
      result: marcadorDelMatch(r).marcador,
      current_hole: r.holesPlayed,
    }
  })
}

