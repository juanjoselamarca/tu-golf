/**
 * Countback del scramble de equipos de club en una ronda de 9 hoyos que sale por el 10
 * (LB Open 2026, Los Leones 10–18). Los "últimos 6" tienen que ser los hoyos 13–18 y los
 * "últimos 3" los 16–18; el card-off arranca en el 10.
 *
 * El camino real: `rankTeams` arma los hoyos con `hoyosDeLaRonda(10, 9)` = [10..18],
 * `calcularScramble` los ordena por número y `rankTeamsWithCountback` le pasa al
 * countback la tarjeta por posición (0 = hoyo 10) con `holeCount` 9.
 *
 * Fixture diseñado para delatar cada error posible:
 *  - Countback por número de hoyo (posiciones 4–9 = hoyos 4–9, sin scores) → los tres empatan.
 *  - Saltarse los últimos 6 → T1 y T2 empatan los últimos 3 y el card-off desde el 10 pone a T2 primero.
 *  - Card-off directo desde el 10 → T2 y T3 antes que T1.
 */
import { describe, it, expect } from 'vitest'
import { rankTeams, type Equipo } from './team-ranking'
import { applyCountback } from '@/golf/core/countback'
import { LEONES_10_18 } from '@/golf/formats/__fixtures__/los-leones-1-9'

const parMap = Object.fromEntries(LEONES_10_18.map(h => [h.numero, h.par]))
const siMap = Object.fromEntries(LEONES_10_18.map(h => [h.numero, h.stroke_index]))

/** Tarjeta del 10 al 18: par + desvío por hoyo. */
const tarjeta = (desvio: Partial<Record<number, number>>) =>
  Object.fromEntries(LEONES_10_18.map(h => [String(h.numero), h.par + (desvio[h.numero] ?? 0)]))

// Los cuatro terminan en +1 (37 golpes, par 36).
// T1: +1 en 10 y 11, −1 en el 13 → últimos 6 (13–18) = −1, últimos 3 = 0.
// T2: +1 en el 13 → últimos 6 = +1, últimos 3 = 0.
// T3: +1 en el 16 → últimos 6 = +1, últimos 3 = +1.
const T1 = tarjeta({ 10: 1, 11: 1, 13: -1 })
const T2 = tarjeta({ 13: 1 })
const T3 = tarjeta({ 16: 1 })
// T4: empata con T2 en los últimos 6 (+1) y en los últimos 3 (0), y lo define el último hoyo:
// +1 en 13 y 16, −1 en el 18 → último 1 = −1 contra el 0 de T2 (paso "último 1" = hoyo 18).
const T4 = tarjeta({ 13: 1, 16: 1, 18: -1 })

const equipo = (id: string, scores: Record<string, number>): Equipo => ({
  id, nombre: id, handicap_equipo: 10, handicap_equipo_juego: 5, handicap_origen: 'club', jugadorIds: [], scores,
})

describe('countback scramble 9 hoyos desde el 10 (Los Leones 10–18)', () => {
  it.each(['gross', 'neto'] as const)('%s: últimos 6 = 13–18 y últimos 3 = 16–18', (modo) => {
    const rows = rankTeams({
      // Entran desordenados a propósito: el orden lo pone el countback.
      equipos: [equipo('T3', T3), equipo('T2', T2), equipo('T4', T4), equipo('T1', T1)],
      jugadores: [], parMap, siMap, courseHcpMap: {},
      holes: 9, hoyoInicio: 10, formato: 'scramble', modo,
    })
    expect(rows.map(r => r.nombre)).toEqual(['T1', 'T4', 'T2', 'T3'])
    expect(rows.map(r => r.holesPlayed)).toEqual([9, 9, 9, 9])
    expect(new Set(rows.map(r => r.diff)).size).toBe(1) // empate real en el score primario
  })

  it('applyCountback con la tarjeta por posición (0 = hoyo 10) y holeCount 9', () => {
    const porPosicion = (s: Record<string, number>) => LEONES_10_18.map(h => s[String(h.numero)])
    const r = applyCountback([
      { id: 'T3', name: 'T3', scores: porPosicion(T3), primaryScore: 37 },
      { id: 'T1', name: 'T1', scores: porPosicion(T1), primaryScore: 37 },
      { id: 'T2', name: 'T2', scores: porPosicion(T2), primaryScore: 37 },
      { id: 'T4', name: 'T4', scores: porPosicion(T4), primaryScore: 37 },
    ], 'lower_wins', 9)
    expect(r.map(x => x.id)).toEqual(['T1', 'T4', 'T2', 'T3'])
    expect(r.every(x => x.resolvedByCountback)).toBe(true)
  })
})
