/**
 * LB-2 (LB Open, 1-dic-2026): el punto del golpe de ventaja del scorer en match play sale del MOTOR.
 *
 * Antes el scorer comparaba los golpes de cada jugador con su course handicap completo
 * (`mios > del rival`): con CH 10 vs 5 en 9 hoyos marcaba los SI 1, 6, 7, 8 y 9, cuando el match
 * (`calcularMatchPlay`, diferencia al 100 %) da el golpe en los SI 1 a 5. Además la grilla le
 * pasaba el SI CRUDO de catálogo (impares en la ida de una cancha de 18), no el que reparte golpes.
 *
 * Propiedad: para todo par de CH 0..36, con 9 y con 18 hoyos, desde los dos jugadores, el punto y
 * la cantidad de golpes del hoyo son los del detalle del motor.
 */
import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useScoreboardCalc } from '@/app/ronda-libre/[codigo]/score/hooks/useScoreboardCalc'
import { matchDeLaRonda } from '@/golf/ronda-libre/match-de-la-ronda'
import type { HoleData, Jugador } from '@/types/ronda'

const A: Jugador = { id: 'a', nombre: 'A', user_id: 'ua', handicap_de_inscripcion: false, scores: {}, handicap: 0, tees: 'azul' }
const B: Jugador = { id: 'b', nombre: 'B', user_id: 'ub', handicap_de_inscripcion: false, scores: {}, handicap: 0, tees: 'azul' }

// SI de catálogo de 18 hoyos (ida = impares, vuelta = pares), como Los Leones: en una ronda de
// 9 el SI crudo NO es una permutación 1..9 y hay que normalizarlo para repartir golpes.
const SI_18 = [7, 15, 1, 11, 3, 17, 9, 13, 5, 8, 16, 2, 12, 4, 18, 10, 14, 6]
const holeDataMap: Record<number, HoleData> = Object.fromEntries(
  SI_18.map((si, i) => [i + 1, { numero: i + 1, par: 4, stroke_index: si, yardaje: null }]),
)
const parMap = Object.fromEntries(SI_18.map((_, i) => [i + 1, 4]))
const hoyosDe = (n: 9 | 18) => Array.from({ length: n }, (_, i) => i + 1)

function calcular(holes: 9 | 18, chA: number, chB: number, activo: 'a' | 'b', modo: 'neto' | 'gross' = 'neto') {
  const ronda = { holes, modo_juego: modo, formato_juego: 'match_play' as const, hoyo_inicio: 1, hcp_pct: null, ronda_libre_jugadores: [A, B] }
  const playerHcp = { a: chA, b: chB }
  const hoyos = hoyosDe(holes)
  const matchResult = matchDeLaRonda({
    ronda,
    scoresPorJugador: {},
    hoyos: Object.values(holeDataMap).map(h => ({ numero: h.numero, par: h.par, stroke_index: h.stroke_index })),
    courseHcpPorJugador: playerHcp,
  })
  const { result } = renderHook(() => useScoreboardCalc({
    ronda, activeJugadorId: activo, jugadores: [A, B], scores: {}, parMap, holeDataMap, playerHcp,
    currentHole: 1, currentHoleIdx: 0, hoyos, matchResult,
  }))
  return { calc: result.current, matchResult: matchResult! }
}

describe('LB-2: golpe de ventaja del scorer = motor de match play', () => {
  it('CH 10 vs 5 en 9 hoyos: el de 10 tiene punto en los SI 1 a 5 del nueve (no en 1, 6, 7, 8, 9)', () => {
    const { calc } = calcular(9, 10, 5, 'a')
    // SI normalizado de la ida: crudos 7,15,1,11,3,17,9,13,5 → 4,8,1,6,2,9,5,7,3.
    // Golpe en SI 1..5 = hoyos 3, 5, 9, 1, 7.
    const conPunto = hoyosDe(9).filter(h => calc.strokeAdvantageOn(h))
    expect(conPunto).toEqual([1, 3, 5, 7, 9])
    // El rival no recibe nada.
    expect(hoyosDe(9).filter(h => calcular(9, 10, 5, 'b').calc.strokeAdvantageOn(h))).toEqual([])
  })

  it('CH iguales: nadie tiene punto', () => {
    const { calc } = calcular(18, 12, 12, 'a')
    expect(hoyosDe(18).some(h => calc.strokeAdvantageOn(h))).toBe(false)
    expect(calc.current.strokesOnHole).toBe(0)
  })

  it('match play gross: nadie tiene punto', () => {
    const { calc } = calcular(18, 20, 3, 'a', 'gross')
    expect(hoyosDe(18).some(h => calc.strokeAdvantageOn(h))).toBe(false)
  })

  for (const holes of [9, 18] as const) {
    it(`propiedad: todo par de CH 0..36 en ${holes} hoyos, desde los dos jugadores, da el punto y los golpes del motor`, () => {
      const fallas: string[] = []
      for (let chA = 0; chA <= 36; chA++) {
        for (let chB = 0; chB <= 36; chB++) {
          for (const activo of ['a', 'b'] as const) {
            const { calc, matchResult } = calcular(holes, chA, chB, activo)
            for (const d of matchResult.holes) {
              const golpes = activo === 'a' ? d.strokesA : d.strokesB
              if (calc.strokeAdvantageOn(d.numero) !== golpes > 0) {
                fallas.push(`CH ${chA}/${chB} ${activo} hoyo ${d.numero}: punto ${calc.strokeAdvantageOn(d.numero)}, motor ${golpes}`)
              }
            }
            // Hoyo actual (1): la cantidad de puntos que dibuja el scorer es la del motor.
            const d1 = matchResult.holes.find(d => d.numero === 1)!
            const golpes1 = activo === 'a' ? d1.strokesA : d1.strokesB
            if (calc.current.strokesOnHole !== golpes1) fallas.push(`CH ${chA}/${chB} ${activo} golpes hoyo 1: ${calc.current.strokesOnHole} vs motor ${golpes1}`)
            if (calc.current.strokeAdvantageOnHole !== golpes1 > 0) fallas.push(`CH ${chA}/${chB} ${activo} punto hoyo 1`)
          }
        }
      }
      expect(fallas.slice(0, 10), `${fallas.length} discrepancias`).toEqual([])
    }, 60_000)
  }
})
