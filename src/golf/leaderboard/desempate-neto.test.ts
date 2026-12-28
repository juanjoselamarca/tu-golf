// #1199: el desempate de un torneo neto individual, de la tarjeta al tablero, por los dos caminos que lo arman.
// R&A/USGA, Procedimientos del Comité 5A(6): en neto se comparan los últimos 9, 6 y 3 con sus golpes restados.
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
  parTotal: 72, totalHoyos: 18, modoJuego: 'neto', formatoJuego: 'stroke_play', courseHoles,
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
