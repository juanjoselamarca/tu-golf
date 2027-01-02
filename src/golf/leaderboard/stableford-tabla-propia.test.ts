// Puntos Stableford propios en el board de torneo: con la tabla del torneo en el contexto (`ctx.tablaStableford`)
// los puntos cambian; sin ella, son exactamente los de siempre (regresión). Discrimina: la tabla propia premia el
// birdie con 5 y deja el bogey en 0, así que el total NO puede coincidir con la oficial salvo por accidente.

import { describe, it, expect } from 'vitest'
import { buildLeaderboardFromLegacy } from './build-from-legacy'
import { buildLeaderboardFromRondaLibre } from './build-from-ronda-libre'
import type { LegacyHcpContext, TournamentLeaderboardContext } from './types'
import type { DBPlayer, DBRondaLibreJugador } from '@/app/torneo/[slug]/types'
import { puntajeDeHoyo } from '@/golf/core/hole-scoring'
import type { TablaStableford } from '@/golf/core/stableford-score'

const PROPIA: TablaStableford = { albatross_or_better: 9, eagle: 7, birdie: 5, par: 2, bogey: 0, double_or_worse: -1 }
// 4 hoyos par 4, SI 1..4, sin hándicap: birdie, par, bogey, doble.
const HOYOS = [1, 2, 3, 4].map((n) => ({ numero: n, par: 4, stroke_index: n }))
const GROSS = { 1: 3, 2: 4, 3: 5, 4: 6 }
const OFICIAL_TOTAL = 3 + 2 + 1 + 0
const PROPIA_TOTAL = 5 + 2 + 0 - 1

const hcp: LegacyHcpContext = { mode: null, tees: null, course: null, courseTees: [], hcpPct: 100, escala: { hoyos: 18 } }
const ctx = (tabla?: TablaStableford): TournamentLeaderboardContext => ({
  desempate: 'ultimos_hoyos', parTotal: 16, totalHoyos: 4, modoJuego: 'gross', formatoJuego: 'stableford', courseHoles: HOYOS, hcp,
  ...(tabla ? { tablaStableford: tabla } : {}),
})

const legacy: DBPlayer = {
  id: 'p1', handicap_at_registration: 0, player_name: 'Jugador 1', profiles: null, category_id: null, tee_id: null,
  categories: null,
  rounds: [{
    id: 'r1', status: 'closed', total_gross: 0, total_net: 0, total_points: 0, round_number: 1,
    hole_scores: Object.entries(GROSS).map(([h, g]) => ({ hole_number: Number(h), gross_score: g })),
  }],
} as unknown as DBPlayer

const rondaLibre: DBRondaLibreJugador = {
  id: 'p1', nombre: 'Jugador 1', user_id: null, handicap_de_inscripcion: false,
  scores: Object.fromEntries(Object.entries(GROSS)), handicap: 0, handicap_index: 0, tees: 'azul', ronda_id: 'r1',
} as unknown as DBRondaLibreJugador

describe('board de torneo con puntos propios', () => {
  it('legacy: sin tabla, los puntos de siempre; con la propia, otros', () => {
    const oficial = buildLeaderboardFromLegacy([legacy], ctx(), 1).players[0]
    const propia = buildLeaderboardFromLegacy([legacy], ctx(PROPIA), 1).players[0]
    expect(oficial.stablefordTotal).toBe(OFICIAL_TOTAL)
    expect(propia.stablefordTotal).toBe(PROPIA_TOTAL)
  })

  it('legacy: el GWI rankea con los mismos puntos de la tabla del torneo', () => {
    const out = buildLeaderboardFromLegacy([legacy], ctx(PROPIA), 1)
    expect(out.gwiInputs[0].currentScore).toBe(PROPIA_TOTAL)
  })

  it('ronda libre: misma tabla, mismo número', () => {
    expect(buildLeaderboardFromRondaLibre([rondaLibre], ctx()).players[0].stablefordTotal).toBe(OFICIAL_TOTAL)
    expect(buildLeaderboardFromRondaLibre([rondaLibre], ctx(PROPIA)).players[0].stablefordTotal).toBe(PROPIA_TOTAL)
  })
})

describe('puntajeDeHoyo (lo que muestran los scorers y firma el servidor)', () => {
  const base = { gross: 3, par: 4, courseHandicap: 0, strokeIndex: 1, holeCount: 18, formato: 'stableford', modo: 'gross' } as const
  it('birdie: 3 con la oficial, 5 con la propia', () => {
    expect(puntajeDeHoyo(base).puntos).toBe(3)
    expect(puntajeDeHoyo({ ...base, tablaStableford: PROPIA }).puntos).toBe(5)
  })
  it('stroke play no puntúa aunque venga una tabla', () => {
    expect(puntajeDeHoyo({ ...base, formato: 'stroke_play', tablaStableford: PROPIA }).puntos).toBe(0)
  })
})
