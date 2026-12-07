import { describe, expect, it } from 'vitest'
import type { MatchResult } from '@/golf/formats/match-play'
import { enOrdenDelTablero, estadoDelMatchEnElScorer, type JugadorDelMatchEnElScorer } from './estado-del-match'

const LADOS = { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } }
const PEREZ: JugadorDelMatchEnElScorer = { nombre: 'Agustín Pérez', lado: 'A' }
const ROSS: JugadorDelMatchEnElScorer = { nombre: 'Cristián Ross', lado: 'B' }

const enJuego = (state: number, holesPlayed = 6): MatchResult =>
  ({ holes: [], holesPlayed, holesRemaining: 9 - holesPlayed, state, isFinished: false, winner: null, display: '', holesWonA: 0, holesWonB: 0, holesHalved: 0, dormie: null })
const terminado = (winner: 'a' | 'b' | null, display: string): MatchResult =>
  ({ ...enJuego(winner === 'a' ? 4 : winner === 'b' ? -4 : 0), isFinished: true, winner, display })

describe('estadoDelMatchEnElScorer (cabecera de cada match en el anotador de la copa)', () => {
  it('quien va arriba se nombra por su equipo y el color es el de su lado', () => {
    expect(estadoDelMatchEnElScorer(enJuego(1), LADOS, [PEREZ, ROSS])).toEqual({ texto: 'Junior 1 UP', lado: 'A' })
    expect(estadoDelMatchEnElScorer(enJuego(-2), LADOS, [PEREZ, ROSS])).toEqual({ texto: 'Senior 2 UP', lado: 'B' })
  })

  it('la tarjeta al revés (Senior primero): el lado sale del jugador, no de la posición', () => {
    expect(estadoDelMatchEnElScorer(enJuego(1), LADOS, [ROSS, PEREZ])).toEqual({ texto: 'Senior 1 UP', lado: 'B' })
  })

  it('iguales, y sin empezar también, sin color', () => {
    expect(estadoDelMatchEnElScorer(enJuego(0), LADOS, [PEREZ, ROSS])).toEqual({ texto: 'Iguales', lado: null })
    expect(estadoDelMatchEnElScorer(enJuego(0, 0), LADOS, [PEREZ, ROSS])).toEqual({ texto: 'Iguales', lado: null })
    expect(estadoDelMatchEnElScorer(null, LADOS, [PEREZ, ROSS])).toEqual({ texto: 'Iguales', lado: null })
  })

  it('hoyo dado: primero quién lo ganó (apellido) y después cómo va el match', () => {
    expect(estadoDelMatchEnElScorer(enJuego(2), LADOS, [PEREZ, ROSS], 'a')).toEqual({ texto: 'Pérez gana el hoyo · 2 UP', lado: 'A' })
    expect(estadoDelMatchEnElScorer(enJuego(0), LADOS, [PEREZ, ROSS], 'b')).toEqual({ texto: 'Ross gana el hoyo · iguales', lado: null })
    expect(estadoDelMatchEnElScorer(terminado('a', '4&3'), LADOS, [PEREZ, ROSS], 'a')).toEqual({ texto: 'Pérez gana el hoyo · ganó 4&3', lado: 'A' })
  })

  it('hoyo dado al que va abajo: el marcador nombra al líder (Fable PR-2)', () => {
    expect(estadoDelMatchEnElScorer(enJuego(-2), LADOS, [PEREZ, ROSS], 'a')).toEqual({ texto: 'Pérez gana el hoyo · Ross 2 UP', lado: 'B' })
    expect(estadoDelMatchEnElScorer(terminado('b', '4&3'), LADOS, [PEREZ, ROSS], 'a')).toEqual({ texto: 'Pérez gana el hoyo · Ross ganó 4&3', lado: 'B' })
  })

  it('dos jugadores del mismo lado (dato mal armado): por apellido, nunca «Junior 1 UP» ambiguo', () => {
    expect(estadoDelMatchEnElScorer(enJuego(1), LADOS, [PEREZ, { ...ROSS, lado: 'A' }]).texto).toBe('Pérez 1 UP')
  })

  it('match terminado: quién ganó y por cuánto; empate', () => {
    expect(estadoDelMatchEnElScorer(terminado('a', '4&3'), LADOS, [PEREZ, ROSS])).toEqual({ texto: 'Junior ganó 4&3', lado: 'A' })
    expect(estadoDelMatchEnElScorer(terminado(null, 'AS'), LADOS, [PEREZ, ROSS])).toEqual({ texto: 'Empate', lado: null })
  })

  it('sin lados conocidos (copia vieja o lectura fallida): por apellido y sin color', () => {
    const sinLado = [{ ...PEREZ, lado: null }, { ...ROSS, lado: null }] as const
    expect(estadoDelMatchEnElScorer(enJuego(1), null, sinLado)).toEqual({ texto: 'Pérez 1 UP', lado: null })
    expect(estadoDelMatchEnElScorer(enJuego(1), LADOS, sinLado)).toEqual({ texto: 'Pérez 1 UP', lado: null })
  })

  it('padre e hijo con el mismo apellido: el nombre de pila (la regla del leaderboard de la copa)', () => {
    const padre = { nombre: 'Juan José Lamarca', lado: null }
    const hijo = { nombre: 'Tomás Lamarca', lado: null }
    expect(estadoDelMatchEnElScorer(enJuego(-1), null, [padre, hijo]).texto).toBe('Tomás 1 UP')
  })
})

describe('enOrdenDelTablero: el equipo 1 (Junior, lado A) siempre arriba (UX LB P1)', () => {
  it('B antes que A en el motor → se pinta A arriba; A antes que B, igual', () => {
    expect(enOrdenDelTablero([ROSS, PEREZ])).toEqual([PEREZ, ROSS])
    expect(enOrdenDelTablero([PEREZ, ROSS])).toEqual([PEREZ, ROSS])
  })
  it('sin lado (no es copa, dato incompleto): el orden de la tarjeta, sin tocar', () => {
    const sinLado = { nombre: 'X', lado: null }
    expect(enOrdenDelTablero([ROSS, sinLado])).toEqual([ROSS, sinLado])
    expect(enOrdenDelTablero([sinLado, PEREZ])).toEqual([sinLado, PEREZ])
  })
  it('no muta la lista del motor (el estado del match la lee en su orden)', () => {
    const delMotor = [ROSS, PEREZ]
    enOrdenDelTablero(delMotor)
    expect(delMotor).toEqual([ROSS, PEREZ])
  })
})
