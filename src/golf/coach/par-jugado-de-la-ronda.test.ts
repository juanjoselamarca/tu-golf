import { describe, it, expect } from 'vitest'
import { parJugadoDeLaRonda } from './hole-pars'

// Catálogo de 18 hoyos (número real → par): front 36, back 35.
const CATALOGO: Record<number, number> = Object.fromEntries(
  [4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 4].map((p, i) => [i + 1, p]),
)
const PARES_18 = Object.fromEntries(Object.entries(CATALOGO).map(([h, p]) => [h, p]))
const nueve = [5, 4, 4, 5, 6, 5, 4, 5, 6]

describe('parJugadoDeLaRonda — over_under del coach sin par inventado', () => {
  it('1) par_per_hole de la ronda manda', () => {
    expect(parJugadoDeLaRonda({ scores: nueve, par_per_hole: PARES_18, hoyosDeLaRonda: 9 }, null, null)).toBe(36)
  })

  it('2) catálogo por número REAL de hoyo: una ronda de 9 desde el 10 suma los pares 10..18', () => {
    const hoyos = [10, 11, 12, 13, 14, 15, 16, 17, 18]
    expect(parJugadoDeLaRonda({ scores: nueve, hoyos, hoyosDeLaRonda: 9 }, CATALOGO, null)).toBe(35)
    // Sin metadata.hoyos, las posiciones son los hoyos 1..9.
    expect(parJugadoDeLaRonda({ scores: nueve, hoyosDeLaRonda: 9 }, CATALOGO, null)).toBe(36)
  })

  it('2) al catálogo le falta el par de un hoyo jugado: no hay par jugado (antes sumaba 4)', () => {
    const incompleto = { ...CATALOGO }
    delete incompleto[5]
    expect(parJugadoDeLaRonda({ scores: nueve, hoyosDeLaRonda: 9 }, incompleto, null)).toBeUndefined()
  })

  it('3) par_total del recorrido solo con la ronda completa; parcial no se prorratea', () => {
    expect(parJugadoDeLaRonda({ scores: [...nueve, ...nueve], hoyosDeLaRonda: 18 }, null, 71)).toBe(71)
    expect(parJugadoDeLaRonda({ scores: [...nueve, null, null], hoyosDeLaRonda: 18 }, null, 71)).toBeUndefined()
  })

  it('sin ninguna fuente: undefined (antes hoyos jugados × 4)', () => {
    expect(parJugadoDeLaRonda({ scores: nueve, hoyosDeLaRonda: 9 }, null, null)).toBeUndefined()
    expect(parJugadoDeLaRonda({ scores: [], hoyosDeLaRonda: 18 }, CATALOGO, 72)).toBeUndefined()
  })
})
