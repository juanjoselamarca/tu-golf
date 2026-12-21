/**
 * buildSpectatorPlayers — el cliente arma el aviso con la misma fuente que el
 * servidor (review PR #634, I-1).
 */
import { describe, it, expect } from 'vitest'
import { buildSpectatorPlayers } from './spectator-players'
import { buildLeaderboard } from '@/lib/ronda/leaderboard'
import { buildRoundUpdatePlayers } from './round-update-payload'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'

const parMap: Record<number, number> = { 1: 4, 2: 4, 3: 3, 4: 4, 5: 5, 6: 4, 7: 3, 8: 4, 9: 5 }
const siMap: Record<number, number> = Object.fromEntries(Object.keys(parMap).map(k => [k, Number(k)]))

describe('buildSpectatorPlayers', () => {
  it('shared ball (scramble, foursome): no rows, each team has its own notification', () => {
    for (const formato of ['scramble', 'foursome']) {
      expect(buildSpectatorPlayers({ formato, totalHoles: 9, leaderboard: [{ nombre: 'Alberto Chadwick', vsParGross: 0, holesPlayed: 3 }] })).toEqual([])
    }
  })

  it('ronda individual NETO: el aviso lleva el vs-par BRUTO, idéntico al que empuja el servidor', () => {
    // Pedro, course hcp 9 en 9 hoyos: un golpe por hoyo. Bruto +3 (5,5,4 en pares 4,4,3), neto E.
    const jugadores = [{ id: 'p', nombre: 'Pedro Silva', user_id: null, handicap_de_inscripcion: false, scores: { '1': 5, '2': 5, '3': 4 }, handicap: 9 }]
    const leaderboard = buildLeaderboard({ tablaStableford: TABLA_STABLEFORD_OFICIAL,
      jugadores, holes: 9, hoyoInicio: 1, parMap, siMap, courseHcpMap: { p: 9 }, modoJuego: 'neto', formatoJuego: 'stroke_play',
    })
    expect(leaderboard[0].vsPar).toBe(0) // el marcador ordena por el neto…
    const cliente = buildSpectatorPlayers({ formato: 'stroke_play', totalHoles: 9, leaderboard })
    const servidor = buildRoundUpdatePlayers({
      jugadores: [{ id: 'p', nombre: 'Pedro Silva' }], scores: { p: jugadores[0].scores }, parMap, totalHoles: 9, hoyos: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    })
    expect(cliente).toEqual(servidor) // …pero el aviso dice +3, como el push.
    expect(cliente[0].vsPar).toBe(3)
  })

  it('individual y best ball: una fila por jugador, desde el leaderboard', () => {
    const players = buildSpectatorPlayers({
      formato: 'best_ball', totalHoles: 18,
      leaderboard: [{ nombre: 'Alberto Chadwick', vsParGross: 2, holesPlayed: 4 }, { nombre: 'Papa', vsParGross: 0, holesPlayed: 0 }],
    })
    expect(players).toEqual([
      { nombre: 'Alberto Chadwick', vsPar: 2, holesCompleted: 4, totalHoles: 18 },
      { nombre: 'Papa', vsPar: 0, holesCompleted: 0, totalHoles: 18 },
    ])
  })
})
