/**
 * Fable #1031 P1-C: un equipo de bola compartida sin hándicap guardado salía del motor con `teamHandicap: 0` y el board
 * mostraba «HCP 0». El número a MOSTRAR queda en null; el reparto de golpes no cambia (`handicapDeEquipoParaHoyos`
 * juega el que falta como 0, y la ronda libre lo marca con `faltaHandicapDeClub`).
 */
import { describe, it, expect } from 'vitest'
import { calcularScramble } from './scramble'
import { calcularFoursome } from './foursome'

const HOYOS = Array.from({ length: 9 }, (_, i) => ({ numero: 10 + i, par: 4, stroke_index: i + 1 }))
const scores = { '10': 5, '11': 4 }

describe('equipo de bola compartida sin hándicap guardado', () => {
  it('scramble: teamHandicap null (no 0); con número, el número', () => {
    expect(calcularScramble({ id: 'a', nombre: 'A', scores, teamHandicap: null }, HOYOS, 36).teamHandicap).toBeNull()
    expect(calcularScramble({ id: 'a', nombre: 'A', scores, teamHandicap: 4 }, HOYOS, 36).teamHandicap).toBe(4)
  })
  it('foursome: teamHandicap null (no 0); con número, el número', () => {
    const base = { id: 'a', nombre: 'A', nombreA: 'X', nombreB: 'Y', scores }
    expect(calcularFoursome({ ...base, teamHandicap: null }, HOYOS, 36).teamHandicap).toBeNull()
    expect(calcularFoursome({ ...base, teamHandicap: 4 }, HOYOS, 36).teamHandicap).toBe(4)
  })
})
