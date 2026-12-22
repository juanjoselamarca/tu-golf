import { describe, expect, it } from 'vitest'
import { gwiPadreHijo, probabilidadesPadreHijo, type ParejaParaGwi } from './gwi-padre-hijo'

// Casos del mockup aprobado (`gen-borrador.mjs` → CASOS_PH; criterios-aceptacion.md §A). Hoyos 10-18: 9 por ronda.
const P = (id: string, neto: number, thru: number): ParejaParaGwi => ({ id, neto, hoyosPorJugar: 9 - thru })
const BASE = [P('lam', -4, 6), P('ros', -3, 5), P('cha', -2, 6), P('vid', -2, 5), P('sot', -1, 6)]

describe('gwiPadreHijo: números del mockup (CASOS_PH)', () => {
  it('eagle, Chadwick pasa a liderar', () => {
    expect(gwiPadreHijo([P('cha', -5, 7), P('lam', -4, 6), P('ros', -3, 5), P('vid', -2, 5), P('sot', -1, 6)]))
      .toEqual({ cha: 52, lam: 27, ros: 16, vid: 5, sot: 1 })
  })
  it('suben dos a la vez', () => {
    expect(gwiPadreHijo([P('lam', -4, 6), P('cha', -3, 7), P('vid', -3, 6), P('ros', -3, 5), P('sot', -1, 6)]))
      .toEqual({ lam: 47, ros: 27, cha: 9, vid: 17, sot: 1 })
  })
  it('una pareja baja (bogey de Ross)', () => {
    expect(gwiPadreHijo([P('lam', -4, 6), P('cha', -2, 6), P('vid', -2, 5), P('ros', -2, 6), P('sot', -1, 6)]))
      .toEqual({ lam: 66, ros: 9, cha: 9, vid: 15, sot: 2 })
  })
  it('empatan el liderato', () => {
    expect(gwiPadreHijo([P('lam', -4, 6), P('ros', -4, 6), P('cha', -2, 6), P('vid', -2, 5), P('sot', -1, 6)]))
      .toEqual({ lam: 43, ros: 43, cha: 4, vid: 9, sot: 1 })
  })
  it('el comité corrige un score', () => {
    const g = gwiPadreHijo([P('lam', -4, 6), P('cha', -3, 6), P('ros', -3, 5), P('vid', -2, 5), P('sot', -1, 6)])
    expect({ lam: g.lam, ros: g.ros, cha: g.cha, vid: g.vid }).toEqual({ lam: 46, ros: 26, cha: 17, vid: 10 })
  })
})

describe('gwiPadreHijo: bordes', () => {
  it('las probabilidades suman 1 (el empate en el 1º se reparte)', () => {
    const p = probabilidadesPadreHijo(BASE)
    expect(Object.values(p).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
  })
  it('dos parejas idénticas reciben lo mismo', () => {
    const p = probabilidadesPadreHijo([P('a', -2, 5), P('b', -2, 5), P('c', 0, 9)])
    expect(p.a).toBeCloseTo(p.b, 12)
  })
  it('todo jugado: el líder 100 % se muestra 99, los demás 0', () => {
    expect(gwiPadreHijo([P('a', -3, 9), P('b', -1, 9)])).toEqual({ a: 99, b: 0 })
  })
  it('todo jugado y empatados en el 1º: 50 / 50', () => {
    expect(gwiPadreHijo([P('a', -3, 9), P('b', -3, 9), P('c', 0, 9)])).toEqual({ a: 50, b: 50, c: 0 })
  })
  it('sin forma de ganar: 0 %; con alguna (aunque mínima): ≥ 1 %', () => {
    // b está 7 atrás con 3 por jugar y a terminó: el mejor caso (3 eagles = −6) no alcanza.
    expect(gwiPadreHijo([P('a', -7, 9), P('b', 0, 6)]).b).toBe(0)
    // Con 4 por jugar sí alcanza (4 eagles = −8): mínima, pero existe.
    expect(gwiPadreHijo([P('a', -7, 9), P('b', 0, 5)]).b).toBe(1)
  })
  it('datos raros no rompen', () => {
    expect(() => gwiPadreHijo([P('a', Number.NaN, 3), { id: 'b', neto: 0, hoyosPorJugar: -2 }])).not.toThrow()
    expect(gwiPadreHijo([])).toEqual({})
  })
})

// Bug del en vivo del Padre-Hijo (16-dic): dos parejas terminadas en −4, la tabla ya las desempató (countback) y el GWI
// mostraba 50 / 50 con flechas cruzadas. Entre terminadas el desempate ya está decidido.
describe('gwiPadreHijo: empate en el 1º y desempate del torneo', () => {
  const T = (id: string, neto: number, desempate?: number): ParejaParaGwi => ({ id, neto, hoyosPorJugar: 0, desempate })

  it('dos terminadas empatadas que el desempate separó: la que lo gana se lleva el empate, la otra 0 (sin 50 / 50)', () => {
    // R y C terminadas en −4 (R gana el desempate); V en +1 con 1 hoyo por jugar y D lejos: nadie más alcanza −4.
    const g = gwiPadreHijo([T('r', -4, 1), T('c', -4, 2), P('v', 1, 8), P('d', 5, 8)])
    expect(g).toEqual({ r: 99, c: 0, v: 0, d: 0 })
  })

  it('el orden de la lista no importa: manda el lugar del desempate', () => {
    const g = gwiPadreHijo([T('c', -4, 2), T('r', -4, 1), P('v', 1, 8)])
    expect(g.r).toBe(99)
    expect(g.c).toBe(0)
  })

  it('la pareja en juego que puede empatar sigue repartiendo en partes iguales con la ganadora del desempate', () => {
    // V en −3 con 1 hoyo: birdie (36 %) empata en −4 con R y C. Countback de V desconocido: R y V se reparten ese
    // empate en partes iguales; C ya perdió contra R y no se lleva nada.
    const p = probabilidadesPadreHijo([T('r', -4, 1), T('c', -4, 2), P('v', -3, 8)])
    expect(p.c).toBe(0)
    expect(p.v).toBeCloseTo(0.04 + 0.36 / 2, 12)
    expect(p.r).toBeCloseTo(0.48 + 0.12 + 0.36 / 2, 12)
    expect(p.r + p.c + p.v).toBeCloseTo(1, 12)
  })

  it('terminadas que el desempate NO separó (mismo lugar): reparto en partes iguales', () => {
    expect(gwiPadreHijo([T('r', -4, 1), T('c', -4, 1), P('v', 1, 8)])).toEqual({ r: 50, c: 50, v: 0 })
  })

  it('sin dato del desempate: el comportamiento de siempre (partes iguales)', () => {
    expect(gwiPadreHijo([T('r', -4), T('c', -4), P('v', 1, 8)])).toEqual({ r: 50, c: 50, v: 0 })
    expect(gwiPadreHijo([T('r', -4, 1), T('c', -4), P('v', 1, 8)])).toEqual({ r: 50, c: 50, v: 0 })
  })

  it('el desempate de una pareja que todavía juega no se usa', () => {
    const conDato: ParejaParaGwi = { ...P('v', -3, 8), desempate: 1 }
    expect(probabilidadesPadreHijo([T('r', -4, 2), conDato])).toEqual(probabilidadesPadreHijo([T('r', -4), P('v', -3, 8)]))
  })
})
