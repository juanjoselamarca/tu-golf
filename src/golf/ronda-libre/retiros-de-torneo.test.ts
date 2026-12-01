import { describe, expect, it } from 'vitest'
import { desdeDelRetiroEnTorneo, retirosDeLaTarjetaDeTorneo } from './retiros-de-torneo'
import { jugadoresQueSiguienteRellena } from './hoyos-sin-rellenar'
import { primerHoyoQueElCierreRellenaria, tarjetasQueFaltanEnElHoyo } from './paso-de-hoyo'

const nueve = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const ida10 = [10, 11, 12, 13, 14, 15, 16, 17, 18]

describe('desdeDelRetiroEnTorneo', () => {
  it('el primer hoyo, en orden de juego, sin golpes', () => {
    expect(desdeDelRetiroEnTorneo({ 1: 4, 2: 5, 3: 3 }, nueve)).toBe(4)
    expect(desdeDelRetiroEnTorneo({ 10: 4, 11: 5 }, ida10)).toBe(12)
  })
  it('sin golpes: desde la salida', () => {
    expect(desdeDelRetiroEnTorneo(undefined, ida10)).toBe(10)
  })
  it('con todos los hoyos anotados no hay retiro que marcar', () => {
    expect(desdeDelRetiroEnTorneo(Object.fromEntries(nueve.map(h => [h, 4])), nueve)).toBeNull()
  })
  it('un hoyo dado (CONCEDE) cuenta como anotado', () => {
    expect(desdeDelRetiroEnTorneo({ 1: 4, 2: -1 }, nueve)).toBe(3)
  })
})

describe('retirosDeLaTarjetaDeTorneo', () => {
  it('individual: solo los jugadores fuera, desde su primer hoyo vacío', () => {
    const r = retirosDeLaTarjetaDeTorneo({
      fuera: new Set(['b']), ordenHoyos: nueve,
      jugadores: [{ id: 'a' }, { id: 'b' }], scores: { a: { 1: 4 }, b: { 1: 5, 2: 6 } }, equipos: [],
    })
    expect(r.jugadores).toEqual({ b: 3 })
    expect(r.equipos).toEqual({})
  })
  it('pareja: retirada solo si TODOS sus miembros están fuera (scramble: con uno sigue el otro)', () => {
    const equipos = [
      { id: 'E1', jugadorIds: ['a', 'b'], scores: { 1: 4, 2: 4 } },
      { id: 'E2', jugadorIds: ['c', 'd'], scores: { 1: 5 } },
    ]
    const r = retirosDeLaTarjetaDeTorneo({ fuera: new Set(['a', 'b', 'c']), ordenHoyos: nueve, jugadores: [], scores: {}, equipos })
    expect(r.equipos).toEqual({ E1: 3 })
  })
  it('sin nadie fuera: vacío', () => {
    const r = retirosDeLaTarjetaDeTorneo({ fuera: new Set(), ordenHoyos: nueve, jugadores: [{ id: 'a' }], scores: {}, equipos: [] })
    expect(r).toEqual({ jugadores: {}, equipos: {} })
  })
})

describe('el retirado en una tarjeta de torneo', () => {
  const jugadores = [{ id: 'a' }, { id: 'b' }]
  const scores = { a: { 1: 4, 2: 4, 3: 4 }, b: { 1: 5 } }
  const retiros = { b: 2 }
  it('«Siguiente» no le pone par; sin retiros (ronda libre stroke play: llegan vacíos) sí', () => {
    expect(jugadoresQueSiguienteRellena({ formato: 'stroke_play', jugadores, scores, hoyo: 3, retiros, ordenHoyos: nueve })).toEqual([])
    expect(jugadoresQueSiguienteRellena({ formato: 'stroke_play', jugadores, scores, hoyo: 3, retiros: {}, ordenHoyos: nueve })).toEqual(['b'])
  })
  it('el paso de hoyo no lo frena (mismo predicado que «Siguiente»; antes el paso no sabía de la tarjeta de torneo)', () => {
    expect(tarjetasQueFaltanEnElHoyo({ formato: 'stroke_play', equipos: [], noConfirman: new Set(), jugadores, scores, hoyo: 3, retiros, ordenHoyos: nueve, matchResult: null, hoyoEnPantalla: 3 })).toEqual([])
  })
  it('no frena el cierre', () => {
    const lleno = { a: Object.fromEntries(nueve.map(h => [h, 4])), b: { 1: 5 } }
    expect(primerHoyoQueElCierreRellenaria({
      formato: 'stroke_play', ordenHoyos: nueve, equipos: [], noConfirman: new Set(), jugadores, scores: lleno, matchResult: null, retiros, hoyoEnPantalla: 9,
    })).toBeNull()
    expect(primerHoyoQueElCierreRellenaria({
      formato: 'stroke_play', ordenHoyos: nueve, equipos: [], noConfirman: new Set(), jugadores, scores: lleno, matchResult: null, hoyoEnPantalla: 9,
    })).toEqual({ hoyo: 2, faltan: ['b'] })
  })
})
