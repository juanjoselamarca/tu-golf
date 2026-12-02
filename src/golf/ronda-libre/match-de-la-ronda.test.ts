import { describe, it, expect } from 'vitest'
import { CONCEDE } from '@/golf/formats/match-play'
import { hoyoFueraDelMatch, hoyoPendienteDelMatch, hoyosSinTerminarDeJugador, matchDecidido, matchDeLaRonda, resultadoDelMatchDecidido } from './match-de-la-ronda'

const hoyos = [1, 2, 3].map(n => ({ numero: n, par: 4, stroke_index: n }))
const ronda = (extra: Record<string, unknown> = {}) => ({
  formato_juego: 'match_play' as const, holes: 3, modo_juego: 'neto' as const, hoyo_inicio: 1,
  ronda_libre_jugadores: [{ id: 'p1', nombre: 'Ana' }, { id: 'p2', nombre: 'Beto' }],
  ...extra,
})
const hcp = { p1: 0, p2: 0 }

describe('matchDeLaRonda — el mismo match en scorer, vista en vivo e historial', () => {
  it('no es match play, falta un jugador o no hay hoyos → null', () => {
    expect(matchDeLaRonda({ ronda: ronda({ formato_juego: 'stroke_play' }), scoresPorJugador: {}, hoyos, courseHcpPorJugador: hcp })).toBeNull()
    expect(matchDeLaRonda({ ronda: ronda({ ronda_libre_jugadores: [{ id: 'p1', nombre: 'Ana' }] }), scoresPorJugador: {}, hoyos, courseHcpPorJugador: hcp })).toBeNull()
    expect(matchDeLaRonda({ ronda: ronda(), scoresPorJugador: {}, hoyos: [], courseHcpPorJugador: hcp })).toBeNull()
    // Fable #950 P2-f: 3 filas no es un match (parDelMatch, la misma regla que la tabla de SI), no "los 2 primeros".
    const tres = [{ id: 'p1', nombre: 'Ana' }, { id: 'p2', nombre: 'Beto' }, { id: 'p3', nombre: 'Caro' }]
    expect(matchDeLaRonda({ ronda: ronda({ ronda_libre_jugadores: tres }), scoresPorJugador: {}, hoyos, courseHcpPorJugador: hcp })).toBeNull()
    expect(matchDeLaRonda({ ronda: ronda(), scoresPorJugador: {}, hoyos, courseHcpPorJugador: hcp, perspectivaId: 'x' })).toBeNull()
  })

  it('cuenta los hoyos concedidos aunque la tarjeta venga cruda de la base (claves string)', () => {
    const r = matchDeLaRonda({ ronda: ronda(), scoresPorJugador: { p1: { '1': CONCEDE }, p2: { '1': 4 } }, hoyos, courseHcpPorJugador: hcp })
    expect(r?.holes[0].result).toBe('conceded_a')
  })

  it('la perspectiva pone al jugador como A', () => {
    const scoresPorJugador = { p1: { 1: 3, 2: 3 }, p2: { 1: 4, 2: 4 } }
    expect(matchDeLaRonda({ ronda: ronda(), scoresPorJugador, hoyos, courseHcpPorJugador: hcp })?.state).toBe(2)
    expect(matchDeLaRonda({ ronda: ronda(), scoresPorJugador, hoyos, courseHcpPorJugador: hcp, perspectivaId: 'p2' })?.state).toBe(-2)
  })

  it('modo neto: reparte la diferencia de course handicap de scoring', () => {
    // Beto recibe 3 (1 por hoyo en 3 hoyos): 4 bruto = 3 neto, empata con Ana.
    const r = matchDeLaRonda({ ronda: ronda(), scoresPorJugador: { p1: { 1: 3, 2: 3, 3: 3 }, p2: { 1: 4, 2: 4, 3: 4 } }, hoyos, courseHcpPorJugador: { p1: 0, p2: 3 } })
    expect(r?.holesHalved).toBe(3)
  })
})

describe('hoyosSinTerminarDeJugador', () => {
  it('mapea cada jugador a su lado del match; fuera del match, ninguno', () => {
    const jugadores = ronda().ronda_libre_jugadores
    const m = matchDeLaRonda({ ronda: ronda(), scoresPorJugador: { p1: { 1: 3, 2: 3 }, p2: { 1: 4, 2: 4 } }, hoyos, courseHcpPorJugador: hcp })
    expect(hoyosSinTerminarDeJugador(m, jugadores, 'p1')).toEqual([3])
    expect(hoyosSinTerminarDeJugador(m, jugadores, 'p2')).toEqual([3])
    expect(hoyosSinTerminarDeJugador(m, jugadores, 'otro')).toEqual([])
    expect(hoyosSinTerminarDeJugador(null, jugadores, 'p1')).toEqual([])
  })
})

describe('resultadoDelMatchDecidido / hoyoFueraDelMatch — Ryder a 9 hoyos (LB Open)', () => {
  const nueve = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
  const ronda9 = ronda({ holes: 9 })
  const jugadores = ronda9.ronda_libre_jugadores
  const match = (p1: Record<number, number>, p2: Record<number, number>) =>
    matchDeLaRonda({ ronda: ronda9, scoresPorJugador: { p1, p2 }, hoyos: nueve, courseHcpPorJugador: hcp })
  // Ana gana los hoyos 1 a 4, empatan el 5 y el 6: 4 arriba con 3 por jugar → 4&3.
  const decididoA = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 4, 6: 4 }
  const decididoB = { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4 }

  it('4&3 en el hoyo 6: dice quién ganó y por cuánto, sin jugar el 7, 8 y 9', () => {
    const m = match(decididoA, decididoB)
    expect(resultadoDelMatchDecidido(m, jugadores)).toBe('Ana gana 4&3')
    expect(hoyoFueraDelMatch(m, 6)).toBe(false)
    expect([7, 8, 9].every(h => hoyoFueraDelMatch(m, h))).toBe(true)
  })

  it('gana el segundo jugador (B): el nombre es el suyo', () => {
    expect(resultadoDelMatchDecidido(match(decididoB, decididoA), jugadores)).toBe('Beto gana 4&3')
  })

  it('en juego (3 arriba con 3 por jugar, dormie) no hay resultado', () => {
    const m = match({ ...decididoA, 4: 4 }, decididoB)
    expect(resultadoDelMatchDecidido(m, jugadores)).toBeNull()
    expect(hoyoFueraDelMatch(m, 7)).toBe(false)
  })

  it('corregir un hoyo que deja el match vivo borra el resultado', () => {
    expect(resultadoDelMatchDecidido(match(decididoA, decididoB), jugadores)).not.toBeNull()
    expect(resultadoDelMatchDecidido(match({ ...decididoA, 2: 5 }, decididoB), jugadores)).toBeNull()
  })

  it('revisión Fable 02-dic: con un hoyo del match sin anotar no se da por decidido (el resultado podría cambiar)', () => {
    // Ana gana 1, 2, 4 y 5; el 3 quedó sin anotar; empatan el 6 y el 7: 4 arriba con 2 por jugar más el 3 pendiente.
    const a = { 1: 3, 2: 3, 4: 3, 5: 3, 6: 4, 7: 4 }
    const b = { 1: 4, 2: 4, 4: 4, 5: 4, 6: 4, 7: 4 }
    const m = match(a, b)
    expect(m?.isFinished).toBe(true)
    expect(matchDecidido(m)).toBe(false)
    expect(resultadoDelMatchDecidido(m, jugadores)).toBeNull()
    expect(hoyoPendienteDelMatch(m)).toBe(3)
    expect(hoyoPendienteDelMatch(match({ ...a, 3: 4 }, { ...b, 3: 4 }))).toBeNull()
    // Anotado el 3, sí.
    expect(matchDecidido(match({ ...a, 3: 4 }, { ...b, 3: 4 }))).toBe(true)
  })

  it('matchDecidido: sin match o en juego, false', () => {
    expect(matchDecidido(null)).toBe(false)
    expect(matchDecidido(match({ 1: 3 }, { 1: 4 }))).toBe(false)
    expect(matchDecidido(match(decididoA, decididoB))).toBe(true)
  })

  it('9 hoyos jugados: «1 UP» o «Match empatado»', () => {
    const todos = (v: number) => Object.fromEntries(nueve.map(h => [h.numero, v]))
    expect(resultadoDelMatchDecidido(match(todos(4), todos(4)), jugadores)).toBe('Match empatado')
    expect(resultadoDelMatchDecidido(match({ ...todos(4), 9: 3 }, todos(4)), jugadores)).toBe('Ana gana 1 UP')
  })

  it('sin match → null', () => {
    expect(resultadoDelMatchDecidido(null, jugadores)).toBeNull()
    expect(hoyoFueraDelMatch(null, 7)).toBe(false)
  })
})
