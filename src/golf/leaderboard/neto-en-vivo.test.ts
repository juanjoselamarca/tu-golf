import { describe, it, expect } from 'vitest'
import { calcularScramble, calcularFoursome } from '@/golf/formats'
import { golpesJugados, rondaConFormaDeCopa } from './neto-en-vivo'
import { computeScrambleStandings, computeFoursomeStandings } from './team-standings'

// Copa Padre-Hijo: 9 hoyos por el 10 (10-18), par 4, SI de la vuelta 1..9 desordenado.
const SI = [5, 1, 7, 3, 9, 2, 8, 4, 6]
const HOYOS = SI.map((si, i) => ({ numero: 10 + i, par: 4, stroke_index: si * 2 }))
const PAR_TOTAL = 36

/** Scores de los primeros `n` hoyos de la vuelta (10, 11, …) con los gross dados. */
function scores(gross: number[]): Record<string, number> {
  return Object.fromEntries(gross.map((g, i) => [String(10 + i), g]))
}

function pareja(id: string, gross: number[], hcpJuego: number) {
  return { id, nombre: id, scores: scores(gross), teamHandicap: hcpJuego * 2, teamHandicapJuego: hcpJuego }
}

// Decisión de Juanjo (PM, 28-dic-2026): cada golpe se resta recién al jugar el hoyo donde la pareja lo recibe (por SI),
// no el hándicap entero desde el primer hoyo (la regla del 8-dic, retirada).
describe('neto a mitad de vuelta: los golpes se restan hoyo a hoyo', () => {
  it('la pareja recibe 6 y ya jugó 4 de los hoyos donde los recibe → lleva 4 restados, no 6', () => {
    const r = calcularScramble(pareja('P6', [5, 4, 5, 4, 4, 4], 6), HOYOS, PAR_TOTAL)
    expect(r.overUnderGross).toBe(2)
    expect(golpesJugados(r)).toBe(4)
    expect(r.overUnderNeto).toBe(2 - 4)
    expect(r.totalNeto).toBe(r.totalGross - 4)
  })

  it('un hoyo jugado: resta solo si la pareja recibe en ese hoyo', () => {
    // El 10 es SI 5 de la vuelta: con 6 golpes recibe, con 4 no.
    expect(calcularScramble(pareja('P', [4], 6), HOYOS, PAR_TOTAL).overUnderNeto).toBe(-1)
    expect(calcularScramble(pareja('P', [4], 4), HOYOS, PAR_TOTAL).overUnderNeto).toBe(0)
  })

  it('sin hoyos jugados: nada que restar', () => {
    expect(calcularScramble(pareja('P', [], 6), HOYOS, PAR_TOTAL).overUnderNeto).toBe(0)
  })

  it('tarjeta terminada: están los 6 golpes', () => {
    const r = calcularScramble(pareja('P', [5, 4, 5, 4, 4, 4, 3, 5, 4], 6), HOYOS, PAR_TOTAL)
    expect(r.holesPlayed).toBe(9)
    expect(r.overUnderNeto).toBe(r.overUnderGross - 6)
  })

  it('foursome: misma regla (recibe 5; en 10-12 le tocan los del 10 y el 11)', () => {
    const r = calcularFoursome({ ...pareja('F', [5, 4, 5], 5), nombreA: 'A', nombreB: 'B' }, HOYOS, PAR_TOTAL)
    expect(r.overUnderNeto).toBe(r.overUnderGross - 2)
  })
})

describe('standings de la copa a mitad de vuelta', () => {
  const hoyos = HOYOS.map(h => h.numero)

  it('ordena por el neto de lo jugado', () => {
    const A = pareja('A', [5, 4, 5, 4, 4, 4], 6) // +2, recibió 4 → −2
    const B = pareja('B', [3, 4, 4, 3, 4, 3, 4], 1) // −3, recibió 1 (el 11) → −4
    const C = pareja('C', [3, 4, 4, 3, 4, 3], 0) // −3
    const t = computeScrambleStandings([A, B, C], HOYOS, PAR_TOTAL, 'scramble', 'neto', 'ultimos_hoyos', hoyos)
    expect(t.map(x => [x.teamId, x.overUnderNeto])).toEqual([['B', -4], ['C', -3], ['A', -2]])
  })

  it('foursome: igual', () => {
    const [a] = computeFoursomeStandings([pareja('A', [5, 4, 5], 5)], {}, HOYOS, PAR_TOTAL, 'foursome', 'neto', 'ultimos_hoyos', hoyos)
    expect(a.overUnderNeto).toBe(2 - 2)
  })

  it('con todas las tarjetas terminadas: hándicap entero y countback por hoyo', () => {
    const A = pareja('A', [5, 4, 5, 4, 4, 4, 3, 5, 4], 6) // +2 − 6 = −4
    const C = pareja('C', [4, 4, 4, 4, 4, 4, 4, 4, 2], 0) // −2, el eagle en el 18
    const D = pareja('D', [4, 4, 4, 4, 4, 4, 2, 4, 4], 0) // −2, el eagle en el 16
    const t = computeScrambleStandings([D, C, A], HOYOS, PAR_TOTAL, 'scramble', 'neto', 'ultimos_hoyos', hoyos)
    expect(t.map(x => [x.teamId, x.overUnderNeto])).toEqual([['A', -4], ['C', -2], ['D', -2]])
    // C y D empatan en los últimos 6 y 3; el último hoyo (18) los separa.
    expect(t[1].claveEmpate).not.toBe(t[2].claveEmpate)
  })
})

describe('rondaConFormaDeCopa — fuente única de la forma', () => {
  it('9 hoyos + bola compartida + neto', () => {
    expect(rondaConFormaDeCopa({ hoyos: 9, formato: 'scramble', modo: 'neto' })).toBe(true)
    expect(rondaConFormaDeCopa({ hoyos: 9, formato: 'foursome', modo: 'neto' })).toBe(true)
  })
  it('18 hoyos, gross, best ball, match play o individual: no', () => {
    expect(rondaConFormaDeCopa({ hoyos: 18, formato: 'scramble', modo: 'neto' })).toBe(false)
    expect(rondaConFormaDeCopa({ hoyos: 9, formato: 'scramble', modo: 'gross' })).toBe(false)
    expect(rondaConFormaDeCopa({ hoyos: 9, formato: 'best_ball', modo: 'neto' })).toBe(false)
    expect(rondaConFormaDeCopa({ hoyos: 9, formato: 'match_play', modo: 'neto' })).toBe(false)
    expect(rondaConFormaDeCopa({ hoyos: 9, formato: 'stroke_play', modo: 'neto' })).toBe(false)
  })
})

// El GWI del Padre-Hijo proyecta en neto los hoyos que faltan: necesita el neto por SI de lo jugado (bruto − golpes
// de los hoyos jugados), con el reparto del motor. Con HCP 3 los golpes caen en el 11 (SI 1), el 15 (SI 2) y el 13 (SI 3).
describe('golpesJugados (los golpes de los hoyos ya jugados)', () => {
  it('sin salir: ninguno; terminada: todos', () => {
    expect(golpesJugados(calcularScramble(pareja('P', [], 3), HOYOS, PAR_TOTAL))).toBe(0)
    expect(golpesJugados(calcularScramble(pareja('P', [4, 4, 4, 4, 4, 4, 4, 4, 4], 3), HOYOS, PAR_TOTAL))).toBe(3)
  })

  it('a mitad de vuelta por el 10: jugados 10-13 → los golpes del 11 y del 13', () => {
    const r = calcularScramble(pareja('P', [4, 4, 4, 4], 3), HOYOS, PAR_TOTAL)
    expect(golpesJugados(r)).toBe(2)
    // Bruto − golpes jugados = el neto del motor.
    expect(r.overUnderGross - golpesJugados(r)).toBe(r.overUnderNeto)
    expect(r.overUnderNeto).toBe(-2)
  })

  it('salida por otro hoyo (jugados 14-18): cuenta los hoyos con bruto, no los primeros de la lista', () => {
    const r = calcularScramble(
      { id: 'P', nombre: 'P', scores: { 14: 4, 15: 4, 16: 4, 17: 4, 18: 4 }, teamHandicap: 6, teamHandicapJuego: 3 },
      HOYOS, PAR_TOTAL,
    )
    expect(r.holesPlayed).toBe(5)
    expect(golpesJugados(r)).toBe(1) // el 15
    expect(r.overUnderGross - golpesJugados(r)).toBe(r.overUnderNeto)
  })

  it('hándicap plus (-1) a mitad de vuelta: devuelve el golpe donde cae y bruto − golpes jugados = neto por SI', () => {
    // Con -1 la pareja DEVUELVE un golpe en el hoyo más fácil (SI 9 → el 14).
    const scores = { 10: 4, 11: 4, 12: 4, 13: 4, 14: 4 }
    const r = calcularScramble({ id: 'P', nombre: 'P', scores, teamHandicap: -2, teamHandicapJuego: -1 }, HOYOS, PAR_TOTAL)
    expect(golpesJugados(r)).toBe(-1)
    expect(r.overUnderGross - golpesJugados(r)).toBe(r.overUnderNeto)
    expect(r.overUnderNeto).toBe(1)
    // Antes de llegar al 14 todavía no lo devolvió.
    const antes = calcularScramble({ id: 'P', nombre: 'P', scores: { 10: 4, 11: 4 }, teamHandicap: -2, teamHandicapJuego: -1 }, HOYOS, PAR_TOTAL)
    expect(golpesJugados(antes)).toBe(0)
    expect(antes.overUnderGross - golpesJugados(antes)).toBe(antes.overUnderNeto)
  })

  it('un score inválido (0) cuenta como no jugado, igual que en el motor', () => {
    const r = calcularScramble({ id: 'P', nombre: 'P', scores: { 10: 4, 11: 0 }, teamHandicap: 6, teamHandicapJuego: 3 }, HOYOS, PAR_TOTAL)
    expect(r.holesPlayed).toBe(1)
    expect(golpesJugados(r)).toBe(0)
  })
})
