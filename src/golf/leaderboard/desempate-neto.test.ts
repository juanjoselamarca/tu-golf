// #1199: el desempate de un torneo neto individual, de la tarjeta al tablero, por los dos caminos que lo arman.
// Se comparan los últimos 9, 6 y 3 con los golpes ya restados hoyo a hoyo, según el stroke index.
import { describe, it, expect } from 'vitest'
import { buildLeaderboardFromRondaLibre } from './build-from-ronda-libre'
import { buildLeaderboardFromLegacy } from './build-from-legacy'
import type { TournamentLeaderboardContext } from './types'
import type { DBPlayer, DBRondaLibreJugador } from '@/app/torneo/[slug]/types'

// SI impares adelante y pares atrás: HCP 20 = un golpe por hoyo y otro más en SI 1 (hoyo 1) y SI 2 (hoyo 10).
const courseHoles = Array.from({ length: 18 }, (_, i) => ({
  numero: i + 1, par: 4, stroke_index: i < 9 ? 2 * i + 1 : 2 * (i - 9) + 2,
}))
const ctx: TournamentLeaderboardContext = {
  desempate: 'ultimos_hoyos', parTotal: 72, totalHoyos: 18, modoJuego: 'neto', formatoJuego: 'stroke_play', courseHoles,
}

// A: HCP 0, 72 (36 atrás). C: HCP 20, 92 (47 adelante, 45 atrás → 35 neto atrás). Los dos, 72 neto.
const A = Array<number>(18).fill(4)
const C = [6, 6, 5, 5, 5, 5, 5, 5, 5, ...Array<number>(9).fill(5)]

const suma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)

describe('desempate neto individual (#1199)', () => {
  it('el caso del issue: 72 y 92 brutos, 72 neto los dos', () => {
    expect([suma(A), suma(C), suma(C.slice(9))]).toEqual([72, 92, 45])
  })

  it('tarjetas de grupo: gana C, 35 neto en los últimos 9 contra 36', () => {
    const jugador = (nombre: string, handicap: number, xs: number[]) => ({
      id: nombre, nombre, user_id: null, handicap_de_inscripcion: false, handicap, handicap_index: handicap,
      tees: 'azul', ronda_id: 'r', scores: Object.fromEntries(xs.map((x, i) => [String(i + 1), x])),
    }) as DBRondaLibreJugador
    const { players, playersByNeto } = buildLeaderboardFromRondaLibre([jugador('A', 0, A), jugador('C', 20, C)], ctx)
    expect(players.map((p) => p.id)).toEqual(['C', 'A'])
    expect(playersByNeto.map((p) => p.id)).toEqual(['C', 'A'])
    expect(players[0].claveEmpate).not.toBe(players[1].claveEmpate)
  })

  it('tarjetas del organizador: el mismo ganador', () => {
    const player = (id: string, hcp: number, xs: number[]) => ({
      id, player_name: id, handicap_at_registration: hcp, profiles: null, categories: null,
      rounds: [{
        round_number: 1, status: 'closed', total_gross: suma(xs), total_net: suma(xs) - hcp, total_points: 0,
        hole_scores: xs.map((x, i) => ({ hole_number: i + 1, gross_score: x })),
      }],
    }) as unknown as DBPlayer
    const { playersByNeto } = buildLeaderboardFromLegacy([player('A', 0, A), player('C', 20, C)], ctx, 1)
    expect(playersByNeto.map((p) => p.id)).toEqual(['C', 'A'])
  })
})

type Hoyos = TournamentLeaderboardContext['courseHoles']
const libre = (id: string, handicap: number, xs: number[]) => ({
  id, nombre: id, user_id: null, handicap_de_inscripcion: false, handicap, handicap_index: handicap,
  tees: 'azul', ronda_id: 'r', scores: Object.fromEntries(xs.map((x, i) => [String(i + 1), x])),
}) as DBRondaLibreJugador
const legacy = (id: string, hcp: number, ...rondas: number[][]) => ({
  id, player_name: id, handicap_at_registration: hcp, profiles: null, categories: null,
  rounds: rondas.map((xs, r) => ({
    round_number: r + 1, status: 'closed', total_gross: suma(xs), total_net: suma(xs) - hcp, total_points: 0,
    hole_scores: xs.map((x, i) => ({ hole_number: i + 1, gross_score: x })),
  })),
}) as unknown as DBPlayer
/** Par 4 en todos los hoyos, más `extra[hoyo]` golpes. */
const tarjeta = (n: number, extra: Record<number, number>) => Array.from({ length: n }, (_, i) => 4 + (extra[i + 1] ?? 0))
const clave = (ps: { id?: string; claveEmpate?: string | null }[]) => Object.fromEntries(ps.map((p) => [p.id, p.claveEmpate]))

describe('desempate neto individual: casos borde', () => {
  // 9 hoyos con SI impares 1..17 (los de una ida de 18): HCP 2 = un golpe en los hoyos 8 y 9.
  const hoyos9: Hoyos = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: 17 - 2 * i }))
  const ctx9: TournamentLeaderboardContext = { ...ctx, parTotal: 36, totalHoyos: 9, courseHoles: hoyos9 }

  it('9 hoyos: decide el neto de los últimos 6, con el SI llevado a 1..9', () => {
    // X: +2 en el 1 y golpes en 8 y 9 → 22 neto en los últimos 6. Y: HCP 0 y par → 24.
    const { playersByNeto } = buildLeaderboardFromRondaLibre([libre('Y', 0, tarjeta(9, {})), libre('X', 2, tarjeta(9, { 1: 2 }))], ctx9)
    expect(playersByNeto.map((p) => p.netTotal)).toEqual([36, 36])
    expect(playersByNeto.map((p) => p.id)).toEqual(['X', 'Y'])
  })

  it('jugador plus: devuelve golpes en los SI más altos, y eso cuenta en los últimos 9', () => {
    // P (+1) devuelve un golpe en el SI 18, el hoyo 18: 71 bruto con birdie en el 1 → 37 neto atrás contra 36.
    const { playersByNeto } = buildLeaderboardFromRondaLibre([libre('P', -1, tarjeta(18, { 1: -1 })), libre('Q', 0, tarjeta(18, {}))], ctx)
    expect(playersByNeto.map((p) => p.netTotal)).toEqual([72, 72])
    expect(playersByNeto.map((p) => p.id)).toEqual(['Q', 'P'])
  })

  it('triple empate: el neto separa a uno y los otros dos siguen empatados', () => {
    const { playersByNeto } = buildLeaderboardFromRondaLibre([libre('A', 0, A), libre('B', 0, A), libre('C', 20, C)], ctx)
    expect(playersByNeto[0].id).toBe('C')
    const k = clave(playersByNeto)
    expect(k.A).toBe(k.B)
    expect(k.C).not.toBe(k.A)
  })

  it('dos rondas: desempata la tarjeta neta de la última, no la de la primera', () => {
    // C cierra mejor en neto en la ronda 2; en la 1 los dos hacen 72 neto con A mejor atrás.
    const C1 = [...tarjeta(18, {}).map((x, i) => x + (i < 9 ? 0 : 2))].map((x, i) => (i < 2 ? x + 1 : x))
    const { playersByNeto } = buildLeaderboardFromLegacy([legacy('A', 0, A, A), legacy('C', 20, C1, C)], ctx, 2)
    expect(playersByNeto.map((p) => p.netTotal)).toEqual([144, 144])
    expect(playersByNeto.map((p) => p.id)).toEqual(['C', 'A'])
  })
})
