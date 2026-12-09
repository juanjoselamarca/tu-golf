import { describe, it, expect } from 'vitest'
import { hoyosDeLaFichaParaLaRonda, nombreDeCanchaDeLaFicha, parMapDe, ratingsDelTeeVerificado } from './ficha-del-jugador'

describe('ficha-del-jugador (#1055)', () => {
  const tee = { rating: 70.1, slope: 124, front_course_rating: 35.2, front_slope_rating: 122, back_course_rating: 34.9, back_slope_rating: 126 }

  it('ratings del tee verificado: los de 18, y en 9 hoyos los publicados del nueve jugado', () => {
    expect(ratingsDelTeeVerificado(tee, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]))
      .toEqual({ cr: 70.1, slope: 124, nineHole: null })
    expect(ratingsDelTeeVerificado(tee, [10, 11, 12, 13, 14, 15, 16, 17, 18]))
      .toEqual({ cr: 70.1, slope: 124, nineHole: { cr9h: 34.9, slope9h: 126 } })
  })

  it('par y SI de cada hoyo de la ronda en la ficha; si falta uno (o su SI), null: nunca dos cartas mezcladas', () => {
    const catalogo = [
      { numero: 1, par: 4, stroke_index: 7 }, { numero: 2, par: 5, stroke_index: 1 }, { numero: 3, par: 3, stroke_index: 9 },
    ]
    expect(hoyosDeLaFichaParaLaRonda(catalogo, [2, 3])).toEqual([{ numero: 2, par: 5, stroke_index: 1 }, { numero: 3, par: 3, stroke_index: 9 }])
    expect(hoyosDeLaFichaParaLaRonda(catalogo, [3, 4])).toBeNull()
    expect(hoyosDeLaFichaParaLaRonda([{ numero: 1, par: 4, stroke_index: null }], [1])).toBeNull()
    expect(parMapDe([{ numero: 2, par: 5, stroke_index: 1 }])).toEqual({ 2: 5 })
  })

  it('el nombre de la cancha sigue a la ficha solo si el de la ronda trae marcador de género', () => {
    const V = 'C.G. Los Leones - Los Leones (VARONES)'
    const D = 'C.G. Los Leones - Los Leones (DAMAS)'
    expect(nombreDeCanchaDeLaFicha(V, D)).toBe(D)
    expect(nombreDeCanchaDeLaFicha('Sur - Norte', 'C.G. Las Brisas De Santo Domingo - Sur - Norte (VARONES)')).toBe('Sur - Norte')
  })
})
