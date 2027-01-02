// Un Stableford se clasifica por PUNTOS en las dos vistas del board: «Gross» = puntos sin hándicap, «Neto» = puntos
// con el course handicap. Antes las vistas Gross/Neto ordenaban por golpes contra el par y el que hizo eagle más
// cuádruple (más puntos, más golpes) quedaba bajo el de par, par, bogey. Discrimina: por golpes el orden es otro.

import { describe, it, expect } from 'vitest'
import { buildLeaderboardFromLegacy } from './build-from-legacy'
import { buildLeaderboardFromRondaLibre } from './build-from-ronda-libre'
import type { LegacyHcpContext, TournamentLeaderboardContext } from './types'
import type { DBPlayer, DBRondaLibreJugador } from '@/app/torneo/[slug]/types'
import type { TablaStableford } from '@/golf/core/stableford-score'

// 3 hoyos par 4, SI 1..3. Con course handicap 3 en 3 hoyos se recibe un golpe por hoyo.
const HOYOS = [1, 2, 3].map((n) => ({ numero: n, par: 4, stroke_index: n }))
// A: eagle, cuádruple, par (14 golpes). B: par, par, bogey (13). C (hcp 3): par, bogey, bogey (14).
const JUGADORES = [
  { id: 'a', nombre: 'Jugador A', hcp: 0, gross: [2, 8, 4] },
  { id: 'b', nombre: 'Jugador B', hcp: 0, gross: [4, 4, 5] },
  { id: 'c', nombre: 'Jugador C', hcp: 3, gross: [4, 5, 5] },
]
// Una propia NO lineal: el eagle vale 7 y el doble o peor resta 1.
const PROPIA: TablaStableford = { albatross_or_better: 9, eagle: 7, birdie: 5, par: 2, bogey: 0, double_or_worse: -1 }
// Una propia que castiga fuerte el desastre: ahí el de eagle más cuádruple queda último.
const CASTIGO: TablaStableford = { albatross_or_better: 4, eagle: 3, birdie: 3, par: 2, bogey: 1, double_or_worse: -5 }

const hcp: LegacyHcpContext = { mode: null, tees: null, course: null, courseTees: [], hcpPct: 100, escala: { hoyos: 18 } }
const ctx = (tabla?: TablaStableford): TournamentLeaderboardContext => ({
  desempate: 'ultimos_hoyos', parTotal: 12, totalHoyos: 3, modoJuego: 'gross', formatoJuego: 'stableford', courseHoles: HOYOS, hcp,
  ...(tabla ? { tablaStableford: tabla } : {}),
})

const legacy: DBPlayer[] = JUGADORES.map((j) => ({
  id: j.id, handicap_at_registration: j.hcp, player_name: j.nombre, profiles: null, category_id: null, tee_id: null,
  categories: null,
  rounds: [{
    id: `r-${j.id}`, status: 'closed', total_gross: 0, total_net: 0, total_points: 0, round_number: 1,
    hole_scores: j.gross.map((g, i) => ({ hole_number: i + 1, gross_score: g })),
  }],
})) as unknown as DBPlayer[]

const rondaLibre: DBRondaLibreJugador[] = JUGADORES.map((j) => ({
  id: j.id, nombre: j.nombre, user_id: null, handicap_de_inscripcion: false,
  scores: Object.fromEntries(j.gross.map((g, i) => [String(i + 1), g])), handicap: j.hcp, handicap_index: j.hcp,
  tees: 'azul', ronda_id: 'r1',
})) as unknown as DBRondaLibreJugador[]

const CAMINOS = [
  ['legacy', (c: TournamentLeaderboardContext) => buildLeaderboardFromLegacy(legacy, c, 1)],
  ['ronda libre', (c: TournamentLeaderboardContext) => buildLeaderboardFromRondaLibre(rondaLibre, c)],
] as const

// Por id: el countback le agrega «(desempate)» al nombre.
const fila = (ps: { id?: string; total: number }[]) => ps.map((p) => [p.id, p.total])

describe.each(CAMINOS)('board Stableford (%s): las dos vistas por puntos', (_camino, build) => {
  it('tabla oficial: Gross por puntos sin hándicap y Neto con hándicap', () => {
    const out = build(ctx())
    // Gross: A 4+0+2 = 6, B 2+2+1 = 5, C 2+1+1 = 4 (por golpes B iría primero).
    expect(fila(out.playersByGross)).toEqual([['a', 6], ['b', 5], ['c', 4]])
    // Neto: C recibe un golpe por hoyo, 3+2+2 = 7.
    expect(fila(out.playersByNeto)).toEqual([['c', 7], ['a', 6], ['b', 5]])
  })

  it('tabla propia no lineal: A 7-1+2 = 8 sobre B 2+2+0 = 4', () => {
    const out = build(ctx(PROPIA))
    expect(fila(out.playersByGross)).toEqual([['a', 8], ['b', 4], ['c', 2]])
    // C neto: birdie neto 5 + par 2 + par 2 = 9.
    expect(fila(out.playersByNeto)).toEqual([['c', 9], ['a', 8], ['b', 4]])
  })

  it('tabla que castiga el desastre: A 3-5+2 = 0 queda bajo B 2+2+1 = 5', () => {
    const out = build(ctx(CASTIGO))
    expect(fila(out.playersByGross)).toEqual([['b', 5], ['c', 4], ['a', 0]])
  })

  it('cada fila lleva en stablefordTotal los puntos de su vista (lo que escribe la celda)', () => {
    const out = build(ctx())
    for (const ps of [out.playersByGross, out.playersByNeto]) for (const p of ps) expect(p.stablefordTotal).toBe(p.total)
  })

  it('el ranking primario de un Stableford gross es la vista Gross', () => {
    const out = build(ctx(PROPIA))
    expect(fila(out.players).slice(0, 3)).toEqual(fila(out.playersByGross))
  })

  it('stroke play no cambia: las vistas siguen por golpes', () => {
    const out = build({ ...ctx(), formatoJuego: 'stroke_play' })
    expect(fila(out.playersByGross)[0]).toEqual(['b', 1])
  })
})
