import { describe, it, expect } from 'vitest'
import type { CopaEnVivo, HoyoDelMatchEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import {
  estadoDelMatch, estadoTrasElHoyo, golpesDelHoyo, indiceInicialDelHoyo, marcadorConNombre,
  marcadorCorto, puntosDeCopa, resultadoDelHoyo, titularDeLaCopa,
} from './copa-texto'

const hoyo = (numero: number, extra: Partial<HoyoDelMatchEnVivo> = {}): HoyoDelMatchEnVivo => ({
  numero, par: 4, golpesA: 4, golpesB: 5, recibeA: 0, recibeB: 0, resultado: 'won_a', estado: 1, trasElCierre: false, ...extra,
})
const match = (extra: Partial<MatchEnVivo> = {}): MatchEnVivo => ({
  id: 'g1', grupo: 'Match 1', codigo: 'C1', a: { nombre: 'Ana', lado: 'A' }, b: { nombre: 'Beto', lado: 'B' },
  estado: 'en_juego', marcador: '1 UP', lider: 'a', jugados: 1, hoyos: [hoyo(1), hoyo(2, { resultado: 'not_played', golpesA: null, golpesB: null, estado: 0 })],
  ...extra,
})
const LADOS = { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } }
const marcador = (extra: Partial<NonNullable<CopaEnVivo['marcador']>> = {}): NonNullable<CopaEnVivo['marcador']> => ({
  oficial: { A: 0, B: 0 }, proyectado: { A: 0, B: 0 }, cerrados: 0, porCerrar: 0, enJuego: 0, sinEmpezar: 6,
  puntosParaGanar: 3.5, decidida: null, virtual: null, ...extra,
})

describe('copa-texto', () => {
  it('puntos con medio', () => {
    expect([0, 0.5, 1, 3.5, 6].map(puntosDeCopa)).toEqual(['0', '½', '1', '3½', '6'])
  })

  it('titular: decidida, virtual, empate y lo que falta', () => {
    const copa = (m: ReturnType<typeof marcador>): CopaEnVivo => ({ lados: LADOS, marcador: m, matches: [] })
    expect(titularDeLaCopa(copa(marcador()))).toBe('Gana el primero en llegar a 3½')
    expect(titularDeLaCopa(copa(marcador({ decidida: 'A' })))).toBe('Junior gana la copa')
    expect(titularDeLaCopa(copa(marcador({ decidida: 'empate' })))).toBe('Copa empatada')
    expect(titularDeLaCopa(copa(marcador({ virtual: 'B' })))).toBe('Senior gana · falta cerrar tarjetas')
    expect(titularDeLaCopa({ lados: null, marcador: null, matches: [] })).toBeNull()
  })

  it('estado del match: por salir, tras el hoyo, por cerrar, final', () => {
    expect(estadoDelMatch(match({ estado: 'sin_empezar' }))).toBe('Por salir')
    expect(estadoDelMatch(match())).toBe('Tras el hoyo 1')
    expect(estadoDelMatch(match({ estado: 'por_cerrar' }))).toBe('Falta cerrar la tarjeta')
    expect(estadoDelMatch(match({ estado: 'cerrado' }))).toBe('Final')
  })

  it('marcador con nombre', () => {
    expect(marcadorConNombre(match())).toBe('Ana 1 UP')
    expect(marcadorConNombre(match({ estado: 'cerrado', marcador: '3&2', lider: 'b' }))).toBe('Beto gana 3&2')
    expect(marcadorConNombre(match({ marcador: 'AS', lider: null }))).toBe('AS')
    expect(marcadorConNombre(match({ estado: 'cerrado', marcador: 'AS', lider: null }))).toBe('Empate')
    expect(marcadorConNombre(match({ estado: 'sin_empezar', marcador: '', lider: null }))).toBe('')
    expect(marcadorCorto(match({ estado: 'cerrado', marcador: '3&2', lider: 'b' }))).toBe('3&2')
    expect(marcadorCorto(match({ estado: 'por_cerrar', marcador: 'AS', lider: null }))).toBe('Empate')
  })

  it('hoyo: golpes, concesión, resultado y estado tras el hoyo', () => {
    expect(golpesDelHoyo(hoyo(1), 'a')).toBe('4')
    expect(golpesDelHoyo(hoyo(1, { resultado: 'conceded_b', golpesB: null }), 'b')).toBe('Conc.')
    expect(golpesDelHoyo(hoyo(1, { golpesA: null }), 'a')).toBe('—')
    expect(resultadoDelHoyo(hoyo(1, { resultado: 'conceded_b' }), 'Ana', 'Beto')).toBe('Beto concedió')
    expect(resultadoDelHoyo(hoyo(1, { resultado: 'not_played', trasElCierre: true }), 'Ana', 'Beto')).toBe('No se jugó: el match ya estaba cerrado')
    expect(estadoTrasElHoyo(hoyo(1, { estado: -2 }), 'Ana', 'Beto')).toBe('Beto 2 UP')
    expect(estadoTrasElHoyo(hoyo(1, { estado: 0, resultado: 'halved' }), 'Ana', 'Beto')).toBe('AS')
  })

  it('al abrir se muestra el último hoyo jugado', () => {
    expect(indiceInicialDelHoyo(match())).toBe(0)
    expect(indiceInicialDelHoyo(match({ hoyos: [hoyo(1), hoyo(2), hoyo(3, { resultado: 'not_played' })] }))).toBe(1)
    expect(indiceInicialDelHoyo(match({ hoyos: [] }))).toBe(0)
  })
})
