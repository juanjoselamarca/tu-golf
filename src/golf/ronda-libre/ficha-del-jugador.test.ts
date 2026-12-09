import { describe, it, expect } from 'vitest'
import { courseHcpConLaFicha, nombreDeCanchaDeLaFicha, parMapDe, ratingsDelTeeVerificado } from './ficha-del-jugador'

describe('ficha-del-jugador (#1055)', () => {
  const tee = { rating: 70.1, slope: 124, front_course_rating: 35.2, front_slope_rating: 122, back_course_rating: 34.9, back_slope_rating: 126 }

  it('ratings del tee verificado: los de 18, y en 9 hoyos los publicados del nueve jugado', () => {
    expect(ratingsDelTeeVerificado(tee, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]))
      .toEqual({ cr: 70.1, slope: 124, nineHole: null })
    expect(ratingsDelTeeVerificado(tee, [10, 11, 12, 13, 14, 15, 16, 17, 18]))
      .toEqual({ cr: 70.1, slope: 124, nineHole: { cr9h: 34.9, slope9h: 126 } })
  })

  it('parMap desde los hoyos de la ficha', () => {
    expect(parMapDe([{ numero: 2, par: 5, stroke_index: 1 }])).toEqual({ 2: 5 })
  })

  it('CH completo con la ficha propia: sus ratings y el par de SUS hoyos (18 y 9)', () => {
    const h18 = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
    // 12.0 × 124/113 + (70.1 − 72) = 11.27 → 11
    expect(courseHcpConLaFicha(12, { cr: 70.1, slope: 124, nineHole: null }, h18, 18)).toBe(11)
    // 9 hoyos con los publicados del nueve: 6.0 × 126/113 + (34.9 − 36) = 5.59 → 6
    expect(courseHcpConLaFicha(12, { cr: 70.1, slope: 124, nineHole: { cr9h: 34.9, slope9h: 126 } }, h18.slice(9), 9)).toBe(6)
    expect(courseHcpConLaFicha(12, { cr: null, slope: 124, nineHole: null }, h18, 18)).toBeNull()
    expect(courseHcpConLaFicha(12, { cr: 70.1, slope: 124, nineHole: null }, [], 18)).toBeNull()
  })

  it('el nombre de la cancha sigue a la ficha solo si el de la ronda trae marcador de género', () => {
    const V = 'C.G. Los Leones - Los Leones (VARONES)'
    const D = 'C.G. Los Leones - Los Leones (DAMAS)'
    expect(nombreDeCanchaDeLaFicha(V, D)).toBe(D)
    expect(nombreDeCanchaDeLaFicha('Sur - Norte', 'C.G. Las Brisas De Santo Domingo - Sur - Norte (VARONES)')).toBe('Sur - Norte')
  })
})
