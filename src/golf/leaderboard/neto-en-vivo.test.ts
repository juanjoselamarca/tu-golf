import { describe, it, expect } from 'vitest'
import { calcularScramble, calcularFoursome } from '@/golf/formats'
import { netoEnVivo, conNetoEnVivo, golpesJugados, netoEnVivoRestaElHcpCompleto, netoEnVivoDeLaTarjeta, estadoDeLaCopaPorConfirmar, rondaConFormaDeCopa } from './neto-en-vivo'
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

describe('netoEnVivoRestaElHcpCompleto (predicado de la copa de 9)', () => {
  const copa = { hole_count: 9, formato: 'scramble', modo: 'neto', status: 'in_progress' }

  it('copa de 9 en scramble o foursome neto, en juego: sí', () => {
    expect(netoEnVivoRestaElHcpCompleto(copa)).toBe(true)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, formato: 'foursome' })).toBe(true)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, status: 'active' })).toBe(true)
  })

  it('torneo de 18, gross, match play, best ball, stroke play individual o cerrado: no', () => {
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, hole_count: 18 })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, hole_count: null })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, modo: 'gross' })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, formato: 'match_play' })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, formato: 'best_ball' })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, formato: 'stroke_play' })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, formato: 'stableford' })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, status: 'closed' })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, status: 'published' })).toBe(false)
    expect(netoEnVivoRestaElHcpCompleto({ ...copa, status: 'open' })).toBe(false)
  })
})

describe('netoEnVivo / conNetoEnVivo', () => {
  it('pareja sin hoyos jugados: sin neto, resultado intacto', () => {
    const r = calcularScramble(pareja('P', [], 6), HOYOS, PAR_TOTAL)
    expect(netoEnVivo(r)).toBeNull()
    expect(conNetoEnVivo(r)).toBe(r)
  })

  it('un hoyo jugado: ya resta los 6 golpes completos', () => {
    const r = calcularScramble(pareja('P', [4], 6), HOYOS, PAR_TOTAL)
    expect(r.overUnderGross).toBe(0)
    expect(netoEnVivo(r)).toBe(-6)
    expect(conNetoEnVivo(r).overUnderNeto).toBe(-6)
    expect(conNetoEnVivo(r).totalNeto).toBe(4 - 6)
  })

  it('caso de Juanjo: recibe 6, va en el hoyo 6 con gross +2 → neto −4 (antes −2)', () => {
    const r = calcularScramble(pareja('P6', [5, 4, 5, 4, 4, 4], 6), HOYOS, PAR_TOTAL)
    expect(r.overUnderGross).toBe(2)
    expect(r.overUnderNeto).toBe(-2) // el motor reparte por SI: 4 de los 6 golpes caen en estos seis hoyos
    expect(netoEnVivo(r)).toBe(-4)
    const vivo = conNetoEnVivo(r)
    expect(vivo.overUnderNeto).toBe(-4)
    expect(vivo.totalGross).toBe(r.totalGross)
    // El detalle por hoyo (neto y golpes) no cambia: es el que lee el countback.
    expect(vivo.holes).toBe(r.holes)
  })

  it('tarjeta terminada: el neto es exactamente el de hoy (motor por SI)', () => {
    const r = calcularScramble(pareja('P', [5, 4, 5, 4, 4, 4, 3, 5, 4], 6), HOYOS, PAR_TOTAL)
    expect(r.holesPlayed).toBe(9)
    expect(netoEnVivo(r)).toBe(r.overUnderNeto)
    expect(conNetoEnVivo(r)).toBe(r)
    expect(r.overUnderNeto).toBe(r.overUnderGross - 6)
  })

  it('hándicap plus (negativo): devuelve los golpes completos', () => {
    const r = calcularScramble(pareja('P', [4, 4], -2), HOYOS, PAR_TOTAL)
    expect(netoEnVivo(r)).toBe(2)
  })

  it('foursome: misma regla', () => {
    const base = pareja('F', [5, 4, 5], 5)
    const r = calcularFoursome({ ...base, nombreA: 'A', nombreB: 'B' }, HOYOS, PAR_TOTAL)
    expect(netoEnVivo(r)).toBe(r.overUnderGross - 5)
  })
})

describe('standings de la copa con el neto en vivo', () => {
  const hoyos = HOYOS.map(h => h.numero)

  it('a mitad de vuelta ordena por el neto con HCP completo', () => {
    // A: recibe 6, gross +2 en 6 hoyos → en vivo −4 (por SI −2).
    // B: recibe 1, gross −3 en 6 hoyos → en vivo −4… se desempata por hoyos jugados; C: recibe 0, gross −3 → −3.
    const A = pareja('A', [5, 4, 5, 4, 4, 4], 6)
    const B = pareja('B', [3, 4, 4, 3, 4, 3, 4], 1)
    const C = pareja('C', [3, 4, 4, 3, 4, 3], 0)
    const porSi = computeScrambleStandings([A, B, C], HOYOS, PAR_TOTAL, 'scramble', 'neto', hoyos)
    const enVivo = computeScrambleStandings([A, B, C], HOYOS, PAR_TOTAL, 'scramble', 'neto', hoyos, true)
    expect(porSi.map(t => [t.teamId, t.overUnderNeto])).toEqual([['B', -4], ['C', -3], ['A', -2]])
    expect(enVivo.map(t => [t.teamId, t.overUnderNeto])).toEqual([['B', -4], ['A', -4], ['C', -3]])
    // Empate provisorio (no terminaron): comparten clave, sin countback.
    expect(enVivo[0].claveEmpate).toBe(enVivo[1].claveEmpate)
  })

  it('con todas las tarjetas terminadas: orden, neto y countback idénticos a hoy', () => {
    const A = pareja('A', [5, 4, 5, 4, 4, 4, 3, 5, 4], 6)
    const B = pareja('B', [3, 4, 4, 3, 4, 3, 4, 5, 6], 1)
    const C = pareja('C', [4, 4, 4, 4, 4, 4, 4, 4, 2], 0)
    const D = pareja('D', [4, 4, 4, 4, 4, 4, 2, 4, 4], 0)
    const porSi = computeScrambleStandings([A, B, C, D], HOYOS, PAR_TOTAL, 'scramble', 'neto', hoyos)
    const enVivo = computeScrambleStandings([A, B, C, D], HOYOS, PAR_TOTAL, 'scramble', 'neto', hoyos, true)
    expect(enVivo).toEqual(porSi)
    const f = (x: typeof porSi) => x.map(t => [t.teamId, t.overUnderNeto, t.claveEmpate])
    expect(f(enVivo)).toEqual(f(porSi))
  })

  it('foursome: el flag se aplica igual', () => {
    const A = pareja('A', [5, 4, 5], 6)
    const enVivo = computeFoursomeStandings([A], {}, HOYOS, PAR_TOTAL, 'foursome', 'neto', hoyos, true)
    expect(enVivo[0].overUnderNeto).toBe(enVivo[0].overUnderGross - 6)
  })

  it('sin el flag (torneos de 18, rondas libres, match play) nada cambia', () => {
    const A = pareja('A', [5, 4, 5, 4, 4, 4], 6)
    const r = computeScrambleStandings([A], HOYOS, PAR_TOTAL, 'scramble', 'neto', hoyos)
    expect(r[0].overUnderNeto).toBe(-2)
  })
})

describe('netoEnVivoDeLaTarjeta — el torneo de una tarjeta', () => {
  const copa = { formato: 'scramble', estado: 'in_progress', hoyos: 9 }
  it('tarjeta de copa de 9 en juego, neto: sí', () => {
    expect(netoEnVivoDeLaTarjeta(copa, 'neto')).toBe(true)
    expect(netoEnVivoDeLaTarjeta({ ...copa, formato: 'foursome', estado: 'active' }, 'neto')).toBe(true)
  })
  it('ronda libre, gross, sin empezar, cerrada, 18 hoyos o match play: no', () => {
    expect(netoEnVivoDeLaTarjeta(null, 'neto')).toBe(false)
    expect(netoEnVivoDeLaTarjeta(undefined, 'neto')).toBe(false)
    expect(netoEnVivoDeLaTarjeta(copa, 'gross')).toBe(false)
    expect(netoEnVivoDeLaTarjeta({ ...copa, estado: 'open' }, 'neto')).toBe(false)
    expect(netoEnVivoDeLaTarjeta({ ...copa, estado: 'closed' }, 'neto')).toBe(false)
    expect(netoEnVivoDeLaTarjeta({ ...copa, hoyos: 18 }, 'neto')).toBe(false)
    expect(netoEnVivoDeLaTarjeta({ ...copa, formato: 'match_play' }, 'neto')).toBe(false)
  })
  it('copia local sin estado ni hoyos: no (hasta que la relectura los traiga)', () => {
    expect(netoEnVivoDeLaTarjeta({ formato: 'scramble' }, 'neto')).toBe(false)
  })
})

describe('estadoDeLaCopaPorConfirmar — cuándo el scorer relee la tarjeta', () => {
  it('copa de bola compartida sin estado (copia local) o sin empezar: relee', () => {
    expect(estadoDeLaCopaPorConfirmar({ formato: 'scramble' }, 'neto')).toBe(true)
    expect(estadoDeLaCopaPorConfirmar({ formato: 'scramble', estado: 'open', hoyos: 9 }, 'neto')).toBe(true)
    expect(estadoDeLaCopaPorConfirmar({ formato: 'foursome', estado: 'draft', hoyos: null }, 'neto')).toBe(true)
  })
  it('ya en juego o terminada: no relee (no suma lecturas por hoyo)', () => {
    expect(estadoDeLaCopaPorConfirmar({ formato: 'scramble', estado: 'in_progress', hoyos: 9 }, 'neto')).toBe(false)
    expect(estadoDeLaCopaPorConfirmar({ formato: 'scramble', estado: 'closed', hoyos: 9 }, 'neto')).toBe(false)
  })
  it('ronda libre, 18 hoyos o formato individual: no relee', () => {
    expect(estadoDeLaCopaPorConfirmar(null, 'neto')).toBe(false)
    expect(estadoDeLaCopaPorConfirmar(undefined, 'neto')).toBe(false)
    expect(estadoDeLaCopaPorConfirmar({ formato: 'scramble', estado: 'open', hoyos: 18 }, 'neto')).toBe(false)
    expect(estadoDeLaCopaPorConfirmar({ formato: 'match_play', estado: 'open', hoyos: 9 }, 'neto')).toBe(false)
  })
})

describe('estadoDeLaCopaPorConfirmar — mira el modo', () => {
  it('copa en gross (o sin modo): no relee, nunca habrá neto en vivo', () => {
    expect(estadoDeLaCopaPorConfirmar({ formato: 'scramble', estado: 'open', hoyos: 9 }, 'gross')).toBe(false)
    expect(estadoDeLaCopaPorConfirmar({ formato: 'scramble' }, null)).toBe(false)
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
    // Bruto − golpes jugados = neto por SI del motor, con o sin neto en vivo (que no toca el bruto ni los hoyos).
    expect(r.overUnderGross - golpesJugados(r)).toBe(r.overUnderNeto)
    expect(conNetoEnVivo(r).overUnderGross - golpesJugados(conNetoEnVivo(r))).toBe(-2)
    expect(conNetoEnVivo(r).overUnderNeto).toBe(-3)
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
