/**
 * Copa estilo Ryder (LB Open 2026): matches de 9 hoyos en Los Leones 1–9, calculados
 * con el motor real (`calcularMatchPlay`) y verificados hoyo a hoyo en los comentarios.
 *
 * SI del catálogo: 1:13 2:7 3:15 4:1 5:11 6:17 7:3 8:9 9:5 → dentro del nueve
 * 4→1, 7→2, 9→3, 2→4, 8→5, 5→6, 1→7, 3→8, 6→9. Par: 4 4 3 5 4 3 4 4 5.
 */
import { describe, it, expect } from 'vitest'
import { calcularMatchPlay, CONCEDE, type MatchResult } from '@/golf/formats/match-play'
import {
  calcularCopaMatchPlay, copaConPuntajePersonalizado, matchDeCopaTerminado, puntosDeMatchDeCopa, puntosParaGanarLaCopa, puntosPorEmpate, valorDeMatch,
  type MatchDeCopa, type LadoDeCopa,
} from '@/golf/formats/copa-match-play'
import { LEONES_1_9 } from './__fixtures__/los-leones-1-9'
import { calcularCopaMatchPlay as calcularCopaAntesDelValor } from './__fixtures__/copa-match-play-v0'

const PAR = [4, 4, 3, 5, 4, 3, 4, 4, 5]

/** Golpes por hoyo desde un arreglo (posición 0 = hoyo 1); `undefined` = hoyo sin anotar. */
function golpes(arr: ReadonlyArray<number | undefined>): Record<string, number> {
  const out: Record<string, number> = {}
  arr.forEach((v, i) => { if (v !== undefined) out[String(i + 1)] = v })
  return out
}
const conDelta = (delta: Partial<Record<number, number>>) => PAR.map((p, i) => p + (delta[i + 1] ?? 0))

function match(a: ReadonlyArray<number | undefined>, b: ReadonlyArray<number | undefined>, chA = 0, chB = 0): MatchResult {
  return calcularMatchPlay(golpes(a), golpes(b), LEONES_1_9, {
    courseHandicapA: chA, courseHandicapB: chB, totalHoles: 9, modo: chA === 0 && chB === 0 ? 'gross' : 'neto',
  })
}

// M1 — gross. A hace par; B hace bogey del 1 al 5. A gana 1..5 → 5 UP con 4 por jugar → 5&4.
const M1_A_GANA_5_Y_4 = match(PAR, conDelta({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }))
// M2 — neto, CH A 3 / B 0: A recibe en 4, 7 y 9. A: 6 en el 4 (neto 5 = B 5, empata),
// 5 en el 7 (neto 4 contra 5 de B, gana); B hace bogey en el 2 (A gana).
// h1 AS, h2 A 1UP, h3-h6 1UP, h7 A 2UP con 2 → dormie, h8 AS → 2 UP con 1 → 2&1.
const M2_A_GANA_2_Y_1 = match(conDelta({ 4: 1, 7: 1 }), conDelta({ 2: 1, 7: 1 }), 3, 0)
// M3 — neto, CH A 10 / B 0: A recibe 1 por hoyo y 2 en el 4. A hace bogey en los 9
// hoyos y B hace par: con 1 golpe cada bogey de A es neto par (AS), salvo el 4 (par 5), donde
// el 6 de A con 2 golpes es neto 4 contra el 5 de B: gana solo ese hoyo → 1 UP al 9.
// (Con el reparto viejo sobre 18 el 4 quedaba neto 5 = AS y el match empataba.)
const M3_A_GANA_1_UP = match(conDelta({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1 }), PAR, 10, 0)
// AS al 9 — gross: B gana el 3 (3 contra 4), A gana el 6 (2 contra 3). Resto par.
const AS_AL_9 = match(conDelta({ 3: 1, 6: -1 }), PAR)
// En juego tras 3 hoyos: B del match gana el 1, AS el 2 y el 3 → 1 DN para A.
const B_ARRIBA_TRAS_3 = match(conDelta({ 1: 1 }).slice(0, 3), PAR.slice(0, 3))
// En juego tras 2 hoyos, todo par → AS.
const AS_TRAS_2 = match(PAR.slice(0, 2), PAR.slice(0, 2))
const SIN_SCORES = match([], [])

const m = (id: string, ladoDeA: LadoDeCopa, resultado: MatchResult | null, adjudicado?: MatchDeCopa['adjudicado']): MatchDeCopa =>
  ({ id, ladoDeA, resultado, adjudicado })
/** Match con la tarjeta todavía abierta (la ronda no se finalizó). */
const abierto = (id: string, ladoDeA: LadoDeCopa, resultado: MatchResult | null): MatchDeCopa =>
  ({ id, ladoDeA, resultado, tarjetaCerrada: false })

describe('fixtures de match play (verificados a mano)', () => {
  it('M1 cierra 5&4 en el hoyo 5', () => {
    expect(M1_A_GANA_5_Y_4).toMatchObject({ isFinished: true, winner: 'a', display: '5&4', holesPlayed: 5 })
    expect(M1_A_GANA_5_Y_4.holes.filter(h => h.afterMatchEnd).map(h => h.numero)).toEqual([6, 7, 8, 9])
  })
  it('M2 cierra 2&1 en el 8 con golpes en 4, 7 y 9', () => {
    expect(M2_A_GANA_2_Y_1).toMatchObject({ isFinished: true, winner: 'a', display: '2&1', holesPlayed: 8 })
    expect(M2_A_GANA_2_Y_1.holes.filter(h => h.strokesA > 0).map(h => h.numero)).toEqual([4, 7, 9])
  })
  it('M3: el segundo golpe del 4 le da el match a A 1 UP', () => {
    expect(M3_A_GANA_1_UP).toMatchObject({ isFinished: true, winner: 'a', display: '1 UP', holesWonA: 1, holesHalved: 8 })
    expect(M3_A_GANA_1_UP.holes.find(h => h.numero === 4)?.strokesA).toBe(2)
  })
  it('AS al 9: terminado, sin ganador', () => {
    expect(AS_AL_9).toMatchObject({ isFinished: true, winner: null, state: 0, holesPlayed: 9 })
  })
  it('matches en juego', () => {
    expect(B_ARRIBA_TRAS_3).toMatchObject({ isFinished: false, state: -1, holesPlayed: 3 })
    expect(AS_TRAS_2).toMatchObject({ isFinished: false, state: 0, holesPlayed: 2 })
    expect(SIN_SCORES).toMatchObject({ isFinished: false, holesPlayed: 0 })
  })
})

describe('calcularCopaMatchPlay', () => {
  it('6 matches: 3 cerrados (2–1) y 3 en juego (arriba / AS / abajo) → oficial 2–1, proyectado 3½–2½', () => {
    const copa = calcularCopaMatchPlay([
      m('m1', 'A', M1_A_GANA_5_Y_4), // A +1
      m('m2', 'B', M2_A_GANA_2_Y_1), // el A del match es del lado B → B +1
      m('m3', 'A', M3_A_GANA_1_UP), // A +1
      m('m4', 'B', B_ARRIBA_TRAS_3), // el B del match (lado A) va arriba → A +1 proyectado
      m('m5', 'A', AS_TRAS_2), // ½ y ½ proyectado
      m('m6', 'A', B_ARRIBA_TRAS_3), // el B del match (lado B) va arriba → B +1 proyectado
    ])
    expect(copa).toEqual({
      oficial: { A: 2, B: 1 },
      proyectado: { A: 3.5, B: 2.5 },
      cerrados: 3, porCerrar: 0, enJuego: 3, sinEmpezar: 0, sinTerminar: 0,
      puntosEnJuego: 6,
      puntosParaGanar: 3.5,
      decidida: null,
      virtual: null,
    })
  })

  it('copa 3–3 con todo cerrado → empate', () => {
    const copa = calcularCopaMatchPlay([
      m('1', 'A', M1_A_GANA_5_Y_4), m('2', 'A', M2_A_GANA_2_Y_1), m('3', 'A', M3_A_GANA_1_UP),
      m('4', 'B', M1_A_GANA_5_Y_4), m('5', 'B', M2_A_GANA_2_Y_1), m('6', 'B', M3_A_GANA_1_UP),
    ])
    expect(copa.oficial).toEqual({ A: 3, B: 3 })
    expect(copa.decidida).toBe('empate')
  })

  it('3–3 hecho de empates AS → empate', () => {
    const copa = calcularCopaMatchPlay(Array.from({ length: 6 }, (_, i) => m(String(i), 'A', AS_AL_9)))
    expect(copa.oficial).toEqual({ A: 3, B: 3 })
    expect(copa.decidida).toBe('empate')
  })

  it('3½ oficiales con matches todavía abiertos → decidida', () => {
    const copa = calcularCopaMatchPlay([
      m('1', 'A', M1_A_GANA_5_Y_4), m('2', 'A', M2_A_GANA_2_Y_1), m('3', 'A', M3_A_GANA_1_UP),
      m('4', 'A', AS_AL_9),
      m('5', 'A', B_ARRIBA_TRAS_3), m('6', 'A', null),
    ])
    expect(copa.oficial).toEqual({ A: 3.5, B: 0.5 })
    expect(copa.enJuego).toBe(1)
    expect(copa.sinEmpezar).toBe(1)
    expect(copa.decidida).toBe('A')
  })

  it('3 oficiales contra 2½ con un match abierto → no decidida (B todavía empata)', () => {
    const copa = calcularCopaMatchPlay([
      m('1', 'A', M1_A_GANA_5_Y_4), m('2', 'A', M2_A_GANA_2_Y_1), m('3', 'A', M3_A_GANA_1_UP),
      m('4', 'B', M1_A_GANA_5_Y_4), m('5', 'B', M2_A_GANA_2_Y_1), m('6', 'A', AS_TRAS_2),
    ])
    expect(copa.oficial).toEqual({ A: 3, B: 2 })
    expect(copa.decidida).toBeNull()
  })

  it('cierre 5&4 suma 1 al ganador aunque queden 4 hoyos sin anotar', () => {
    const copa = calcularCopaMatchPlay([m('1', 'A', M1_A_GANA_5_Y_4)])
    expect(copa.oficial).toEqual({ A: 1, B: 0 })
    expect(copa.cerrados).toBe(1)
    expect(copa.decidida).toBe('A')
  })

  it('lista vacía → todo en cero, sin decidir', () => {
    expect(calcularCopaMatchPlay([])).toEqual({
      oficial: { A: 0, B: 0 }, proyectado: { A: 0, B: 0 },
      cerrados: 0, porCerrar: 0, enJuego: 0, sinEmpezar: 0, sinTerminar: 0, puntosEnJuego: 0, puntosParaGanar: 0.5, decidida: null, virtual: null,
    })
  })

  it("ladoDeA='B' invierte el punto, cerrado y en juego", () => {
    expect(puntosDeMatchDeCopa(m('x', 'A', M1_A_GANA_5_Y_4)).puntos).toEqual({ A: 1, B: 0 })
    expect(puntosDeMatchDeCopa(m('x', 'B', M1_A_GANA_5_Y_4)).puntos).toEqual({ A: 0, B: 1 })
    expect(puntosDeMatchDeCopa(m('x', 'A', B_ARRIBA_TRAS_3)).puntos).toEqual({ A: 0, B: 1 })
    expect(puntosDeMatchDeCopa(m('x', 'B', B_ARRIBA_TRAS_3)).puntos).toEqual({ A: 1, B: 0 })
  })

  it('AS al 9 da ½ y ½ oficial', () => {
    expect(puntosDeMatchDeCopa(m('x', 'A', AS_AL_9))).toEqual({ estado: 'cerrado', puntos: { A: 0.5, B: 0.5 } })
    expect(calcularCopaMatchPlay([m('x', 'B', AS_AL_9)]).decidida).toBe('empate')
  })

  it('adjudicado manda sobre los scores (cerrado, en juego y sin tarjeta)', () => {
    expect(puntosDeMatchDeCopa(m('x', 'A', M1_A_GANA_5_Y_4, 'B'))).toEqual({ estado: 'cerrado', puntos: { A: 0, B: 1 } })
    expect(puntosDeMatchDeCopa(m('x', 'A', B_ARRIBA_TRAS_3, 'A'))).toEqual({ estado: 'cerrado', puntos: { A: 1, B: 0 } })
    expect(puntosDeMatchDeCopa(m('x', 'A', null, 'empate'))).toEqual({ estado: 'cerrado', puntos: { A: 0.5, B: 0.5 } })
    const copa = calcularCopaMatchPlay([m('1', 'A', M1_A_GANA_5_Y_4, 'B'), m('2', 'A', B_ARRIBA_TRAS_3, 'A')])
    expect(copa).toMatchObject({ oficial: { A: 1, B: 1 }, proyectado: { A: 1, B: 1 }, cerrados: 2, enJuego: 0 })
  })

  it('un match sin empezar no suma al proyectado (null o sin hoyos jugados)', () => {
    const copa = calcularCopaMatchPlay([m('1', 'A', null), m('2', 'A', SIN_SCORES), m('3', 'B', AS_TRAS_2)])
    expect(copa).toMatchObject({ oficial: { A: 0, B: 0 }, proyectado: { A: 0.5, B: 0.5 }, sinEmpezar: 2, enJuego: 1 })
  })

  it('ambos conceden el mismo hoyo → hoyo empatado, el match va AS en juego', () => {
    const r = calcularMatchPlay({ 1: CONCEDE }, { 1: CONCEDE }, LEONES_1_9, { courseHandicapA: 0, courseHandicapB: 0, totalHoles: 9 })
    expect(r).toMatchObject({ holesPlayed: 1, holesHalved: 1, state: 0, isFinished: false })
    expect(puntosDeMatchDeCopa(m('x', 'A', r))).toEqual({ estado: 'en_juego', puntos: { A: 0.5, B: 0.5 } })
  })
})

describe('oficial contra virtual (LB-9): la tarjeta abierta no da puntos oficiales', () => {
  it('5&4 con la tarjeta abierta → por cerrar: suma al proyectado, no al oficial', () => {
    expect(puntosDeMatchDeCopa(abierto('x', 'A', M1_A_GANA_5_Y_4))).toEqual({ estado: 'por_cerrar', puntos: { A: 1, B: 0 } })
    const copa = calcularCopaMatchPlay([abierto('1', 'A', M1_A_GANA_5_Y_4)])
    expect(copa).toMatchObject({ oficial: { A: 0, B: 0 }, proyectado: { A: 1, B: 0 }, cerrados: 0, porCerrar: 1, decidida: null, virtual: 'A' })
  })

  it('el mismo 5&4 con la tarjeta cerrada → oficial y decidida', () => {
    const copa = calcularCopaMatchPlay([{ ...abierto('1', 'A', M1_A_GANA_5_Y_4), tarjetaCerrada: true }])
    expect(copa).toMatchObject({ oficial: { A: 1, B: 0 }, cerrados: 1, porCerrar: 0, decidida: 'A', virtual: null })
  })

  it('3½ con un match por cerrar → virtual, no decidida; al cerrar la tarjeta pasa a decidida', () => {
    const base = [
      m('1', 'A', M1_A_GANA_5_Y_4), m('2', 'A', M2_A_GANA_2_Y_1), m('3', 'A', AS_AL_9),
      m('5', 'B', B_ARRIBA_TRAS_3), m('6', 'A', null),
    ]
    const virtual = calcularCopaMatchPlay([...base, abierto('4', 'A', M3_A_GANA_1_UP)])
    expect(virtual).toMatchObject({ oficial: { A: 2.5, B: 0.5 }, decidida: null, virtual: 'A', porCerrar: 1 })
    const oficial = calcularCopaMatchPlay([...base, m('4', 'A', M3_A_GANA_1_UP)])
    expect(oficial).toMatchObject({ oficial: { A: 3.5, B: 0.5 }, decidida: 'A', virtual: null })
  })

  it('3–3 con un empate AS todavía por cerrar → empate virtual', () => {
    const copa = calcularCopaMatchPlay([
      m('1', 'A', M1_A_GANA_5_Y_4), m('2', 'A', M2_A_GANA_2_Y_1), m('3', 'B', M1_A_GANA_5_Y_4),
      m('4', 'B', M2_A_GANA_2_Y_1), m('5', 'A', AS_AL_9), abierto('6', 'A', AS_AL_9),
    ])
    expect(copa).toMatchObject({ oficial: { A: 2.5, B: 2.5 }, proyectado: { A: 3, B: 3 }, decidida: null, virtual: 'empate' })
  })

  it('un match en juego nunca da virtual (puede darse vuelta)', () => {
    const copa = calcularCopaMatchPlay([abierto('1', 'B', B_ARRIBA_TRAS_3)])
    expect(copa).toMatchObject({ enJuego: 1, porCerrar: 0, virtual: null, decidida: null })
  })

  it('una tarjeta abierta de un match en juego sigue en juego', () => {
    expect(puntosDeMatchDeCopa(abierto('x', 'A', AS_TRAS_2)).estado).toBe('en_juego')
  })
})

describe('tarjeta cerrada con el match sin terminar (P2-1): no suma ni se proyecta', () => {
  it('B arriba tras el 3 y la tarjeta cerrada → sin terminar, 0 puntos, fuera del «si terminara ahora»', () => {
    const cerrada = { ...abierto('x', 'B', B_ARRIBA_TRAS_3), tarjetaCerrada: true }
    expect(puntosDeMatchDeCopa(cerrada)).toEqual({ estado: 'sin_terminar', puntos: { A: 0, B: 0 } })
    const copa = calcularCopaMatchPlay([cerrada, m('2', 'A', M1_A_GANA_5_Y_4)])
    expect(copa).toMatchObject({ oficial: { A: 1, B: 0 }, proyectado: { A: 1, B: 0 }, enJuego: 0, sinTerminar: 1, cerrados: 1, decidida: null })
  })
  it('todo lo demás empatado no la da por empatada: el match sin terminar lo resuelve el comité', () => {
    const copa = calcularCopaMatchPlay([m('1', 'A', AS_AL_9), { ...abierto('2', 'A', AS_TRAS_2), tarjetaCerrada: true }])
    expect(copa).toMatchObject({ decidida: null, virtual: null, sinTerminar: 1 })
  })
  it('la adjudicación del comité manda sobre el sin terminar', () => {
    expect(puntosDeMatchDeCopa({ ...abierto('x', 'B', B_ARRIBA_TRAS_3), tarjetaCerrada: true, adjudicado: 'A' })).toEqual({ estado: 'cerrado', puntos: { A: 1, B: 0 } })
  })
})

describe('WD sin adjudicación: el anotador concede los hoyos que faltan y el match se cierra solo', () => {
  it('B se retira tras el 3 (AS): conceder del 4 al 7 cierra 4&2 para A', () => {
    // A hace par en los 3 primeros, B también (AS). Desde el 4, B (WD) concede cada hoyo.
    const a = golpes(PAR.slice(0, 7))
    const b = golpes([...PAR.slice(0, 3), CONCEDE, CONCEDE, CONCEDE, CONCEDE])
    const r = calcularMatchPlay(a, b, LEONES_1_9, { courseHandicapA: 0, courseHandicapB: 0, totalHoles: 9, modo: 'gross' })
    // 4 hoyos concedidos (4-7) → A 4 UP con 2 por jugar → 4&2.
    expect(r).toMatchObject({ isFinished: true, winner: 'a', display: '4&2' })
    expect(puntosDeMatchDeCopa(m('wd', 'B', r))).toEqual({ estado: 'cerrado', puntos: { A: 0, B: 1 } })
    expect(puntosDeMatchDeCopa(abierto('wd', 'B', r)).estado).toBe('por_cerrar')
  })
})

describe('propiedades del marcador (matches aleatorios con semilla fija)', () => {
  // LCG determinista: el test no depende de Math.random.
  let semilla = 20261210
  const azar = () => { semilla = (semilla * 1664525 + 1013904223) % 2 ** 32; return semilla / 2 ** 32 }
  const entero = (min: number, max: number) => min + Math.floor(azar() * (max - min + 1))

  function matchAzaroso(i: number): MatchDeCopa {
    const jugados = entero(0, 9)
    const a = PAR.slice(0, jugados).map(p => (azar() < 0.05 ? CONCEDE : p + entero(-1, 2)))
    const b = PAR.slice(0, jugados).map(p => (azar() < 0.05 ? CONCEDE : p + entero(-1, 2)))
    const r = azar() < 0.1 ? null : match(a, b, entero(0, 18), entero(0, 18))
    const adj = azar() < 0.1 ? (['A', 'B', 'empate'] as const)[entero(0, 2)] : null
    return { ...m(String(i), azar() < 0.5 ? 'A' : 'B', r, adj), tarjetaCerrada: azar() < 0.7 }
  }

  it('oficial suma lo cerrado; proyectado ≥ oficial; decidida solo con puntos oficiales', () => {
    for (let vuelta = 0; vuelta < 400; vuelta++) {
      const matches = Array.from({ length: entero(0, 12) }, (_, i) => matchAzaroso(i))
      const copa = calcularCopaMatchPlay(matches)
      expect(copa.oficial.A + copa.oficial.B).toBe(copa.cerrados)
      expect(copa.proyectado.A + copa.proyectado.B).toBe(copa.cerrados + copa.porCerrar + copa.enJuego)
      expect(copa.proyectado.A).toBeGreaterThanOrEqual(copa.oficial.A)
      expect(copa.proyectado.B).toBeGreaterThanOrEqual(copa.oficial.B)
      expect(copa.cerrados + copa.porCerrar + copa.enJuego + copa.sinEmpezar + copa.sinTerminar).toBe(matches.length)
      // virtual y decidida nunca a la vez; virtual nunca contradice lo oficial ya decidido.
      if (copa.decidida != null) expect(copa.virtual).toBeNull()
      if (copa.decidida === 'A') expect(copa.oficial.A).toBeGreaterThanOrEqual(copa.puntosParaGanar)
      if (copa.decidida === 'B') expect(copa.oficial.B).toBeGreaterThanOrEqual(copa.puntosParaGanar)
      if (copa.decidida === 'empate') expect(copa.cerrados).toBe(matches.length)
      if (copa.decidida == null && matches.length > 0) {
        expect(Math.max(copa.oficial.A, copa.oficial.B)).toBeLessThan(copa.puntosParaGanar)
        expect(copa.cerrados).toBeLessThan(matches.length)
      }
    }
  })
})

describe('valor por match (decisión 01-dic): 1, 2 o 3 puntos', () => {
  const conValor = (match: MatchDeCopa, valor: number): MatchDeCopa => ({ ...match, valor })

  it('puntos para ganar = puntos en juego / 2 + ½ (6×1 → 3½, un match a 2 → 4, dos a 2 → 4½)', () => {
    const seis = Array.from({ length: 6 }, (_, i) => m(String(i), 'A', SIN_SCORES))
    expect(calcularCopaMatchPlay(seis)).toMatchObject({ puntosEnJuego: 6, puntosParaGanar: 3.5 })
    expect(calcularCopaMatchPlay([conValor(seis[0], 2), ...seis.slice(1)])).toMatchObject({ puntosEnJuego: 7, puntosParaGanar: 4 })
    expect(calcularCopaMatchPlay([conValor(seis[0], 2), conValor(seis[1], 2), ...seis.slice(2)]))
      .toMatchObject({ puntosEnJuego: 8, puntosParaGanar: 4.5 })
    expect(puntosParaGanarLaCopa(7)).toBe(4)
  })

  it('un match a 2: ganarlo da 2, el AS da 1 y 1, en juego proyecta 2 al que va arriba', () => {
    expect(puntosDeMatchDeCopa(conValor(m('1', 'A', M1_A_GANA_5_Y_4), 2)).puntos).toEqual({ A: 2, B: 0 })
    expect(puntosDeMatchDeCopa(conValor(m('1', 'A', AS_AL_9), 2)).puntos).toEqual({ A: 1, B: 1 })
    expect(puntosDeMatchDeCopa(conValor(m('1', 'A', B_ARRIBA_TRAS_3), 2))).toEqual({ estado: 'en_juego', puntos: { A: 0, B: 2 } })
    expect(puntosDeMatchDeCopa(conValor(m('1', 'B', AS_TRAS_2), 3)).puntos).toEqual({ A: 1.5, B: 1.5 })
    expect(puntosDeMatchDeCopa(conValor(m('1', 'A', SIN_SCORES), 3)).puntos).toEqual({ A: 0, B: 0 })
    expect(puntosDeMatchDeCopa(conValor(m('1', 'A', null, 'B'), 3)).puntos).toEqual({ A: 0, B: 3 })
  })

  it('con el de capitanes a 2, tres matches de 1 no alcanzan: hace falta el 4º punto', () => {
    const copa = calcularCopaMatchPlay([
      m('1', 'A', M1_A_GANA_5_Y_4), m('2', 'A', M2_A_GANA_2_Y_1), m('3', 'A', M3_A_GANA_1_UP),
      conValor(m('cap', 'A', B_ARRIBA_TRAS_3), 2), m('5', 'A', SIN_SCORES), m('6', 'A', SIN_SCORES),
    ])
    expect(copa.oficial).toEqual({ A: 3, B: 0 })
    expect(copa.proyectado).toEqual({ A: 3, B: 2 })
    expect(copa.decidida).toBeNull()
    const conCapitanes = calcularCopaMatchPlay([
      m('1', 'A', M1_A_GANA_5_Y_4), m('2', 'A', M2_A_GANA_2_Y_1), m('3', 'A', AS_AL_9),
      conValor(m('cap', 'A', M3_A_GANA_1_UP), 2), m('5', 'A', SIN_SCORES), m('6', 'A', SIN_SCORES),
    ])
    expect(conCapitanes.oficial).toEqual({ A: 4.5, B: 0.5 })
    expect(conCapitanes.decidida).toBe('A')
  })

  it('empate en puntos con valores: todos cerrados y nadie llega → empate; virtual con la tarjeta abierta', () => {
    // 2 + 1 + 1 = 4 en juego, gana con 2½. A gana el de 2, B gana los dos de 1 → 2–2.
    const copa = [conValor(m('cap', 'A', M1_A_GANA_5_Y_4), 2), m('2', 'B', M2_A_GANA_2_Y_1), m('3', 'B', M3_A_GANA_1_UP)]
    expect(calcularCopaMatchPlay(copa)).toMatchObject({ oficial: { A: 2, B: 2 }, decidida: 'empate', virtual: null })
    const abiertoElDe2 = [{ ...copa[0], tarjetaCerrada: false }, copa[1], copa[2]]
    expect(calcularCopaMatchPlay(abiertoElDe2)).toMatchObject({ oficial: { A: 0, B: 2 }, decidida: null, virtual: 'empate' })
  })

  it('valorDeMatch: solo 1, 2 o 3; lo demás (null, 0, 4, 1.5, "2") vale 1', () => {
    expect([1, 2, 3].map(valorDeMatch)).toEqual([1, 2, 3])
    expect([null, undefined, 0, 4, 1.5, '2', -1].map(valorDeMatch)).toEqual([1, 1, 1, 1, 1, 1, 1])
  })

  it('copaConPuntajePersonalizado: solo si algún match vale ≠ 1 o lleva «Capitanes»', () => {
    expect(copaConPuntajePersonalizado([])).toBe(false)
    expect(copaConPuntajePersonalizado([{ valor: 1 }, { valor: null }, { capitanes: false }])).toBe(false)
    expect(copaConPuntajePersonalizado([{ valor: 1 }, { valor: 2 }])).toBe(true)
    expect(copaConPuntajePersonalizado([{ valor: 1, capitanes: true }])).toBe(true)
  })

  const RESULTADOS = [M1_A_GANA_5_Y_4, M2_A_GANA_2_Y_1, M3_A_GANA_1_UP, AS_AL_9, B_ARRIBA_TRAS_3, AS_TRAS_2, SIN_SCORES, null]
  function generador(inicial: number) {
    let semilla = inicial
    const azar = () => { semilla = (semilla * 1664525 + 1013904223) % 2 ** 32; return semilla / 2 ** 32 }
    const entero = (min: number, max: number) => min + Math.floor(azar() * (max - min + 1))
    const copa = (min: number, conValores: boolean): MatchDeCopa[] => Array.from({ length: entero(min, 10) }, (_, i) => ({
      id: String(i), ladoDeA: azar() < 0.5 ? 'A' : 'B', resultado: RESULTADOS[entero(0, RESULTADOS.length - 1)],
      adjudicado: azar() < 0.1 ? (['A', 'B', 'empate'] as const)[entero(0, 2)] : null, tarjetaCerrada: azar() < 0.7,
      ...(conValores ? { valor: entero(1, 3) } : {}),
    }))
    return copa
  }

  it('REGRESIÓN: con todos los matches a 1 el marcador es idéntico al del motor de ANTES (oráculo congelado, 400 copas al azar)', () => {
    const copaAlAzar = generador(20261201)
    for (let vuelta = 0; vuelta < 400; vuelta++) {
      const sinValor = copaAlAzar(0, false)
      const aUno = sinValor.map((x) => ({ ...x, valor: 1 }))
      // El motor de antes no conocía puntosEnJuego: se compara todo lo demás contra él, campo a campo.
      const antes = calcularCopaAntesDelValor(sinValor)
      for (const copa of [calcularCopaMatchPlay(aUno), calcularCopaMatchPlay(sinValor)]) {
        const { puntosEnJuego, ...resto } = copa
        expect(resto).toEqual(antes)
        expect(puntosEnJuego).toBe(sinValor.length)
      }
      // Y la fórmula de siempre, escrita literal.
      expect(antes.puntosParaGanar).toBe(sinValor.length / 2 + 0.5)
    }
  })

  it('empate: cada lado se lleva la mitad del valor (½, 1, 1½) — puntosPorEmpate', () => {
    expect([1, 2, 3].map(puntosPorEmpate)).toEqual([0.5, 1, 1.5])
    expect(puntosPorEmpate(undefined)).toBe(0.5)
    expect(puntosPorEmpate(7)).toBe(0.5)
  })

  it('propiedades con valores al azar: oficial y proyectado suman los valores; decidida y virtual coherentes', () => {
    const copaAlAzar = generador(1012026)
    for (let vuelta = 0; vuelta < 400; vuelta++) {
      const matches = copaAlAzar(1, true)
      const copa = calcularCopaMatchPlay(matches)
      const valorDe = (estados: string[]) => matches
        .filter((x) => estados.includes(puntosDeMatchDeCopa(x).estado)).reduce((t, x) => t + (x.valor ?? 1), 0)
      expect(copa.puntosEnJuego).toBe(matches.reduce((t, x) => t + (x.valor ?? 1), 0))
      expect(copa.oficial.A + copa.oficial.B).toBe(valorDe(['cerrado']))
      expect(copa.proyectado.A + copa.proyectado.B).toBe(valorDe(['cerrado', 'por_cerrar', 'en_juego']))
      if (copa.decidida != null) expect(copa.virtual).toBeNull()
      if (copa.decidida === 'A') expect(copa.oficial.A).toBeGreaterThanOrEqual(copa.puntosParaGanar)
      if (copa.decidida === 'B') expect(copa.oficial.B).toBeGreaterThanOrEqual(copa.puntosParaGanar)
      if (copa.decidida === 'empate') expect(copa.oficial.A).toBe(copa.oficial.B)
    }
  })
})

describe('matchDeCopaTerminado', () => {
  it('terminado = decidido, con la tarjeta cerrada o por cerrar; nunca en juego, sin empezar ni sin terminar', () => {
    expect(matchDeCopaTerminado('cerrado')).toBe(true)
    expect(matchDeCopaTerminado('por_cerrar')).toBe(true)
    expect(matchDeCopaTerminado('en_juego')).toBe(false)
    expect(matchDeCopaTerminado('sin_empezar')).toBe(false)
    expect(matchDeCopaTerminado('sin_terminar')).toBe(false)
  })
})
