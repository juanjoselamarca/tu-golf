import { describe, it, expect } from 'vitest'
import { tarjetaParaScorecard } from './tarjeta-para-scorecard'

describe('tarjetaParaScorecard', () => {
  it('numera por posición, conserva el par desconocido y omite los hoyos sin score', () => {
    const { holes, scores } = tarjetaParaScorecard([5, null, 4], [4, 3, null])
    expect(holes).toEqual([
      { numero: 1, par: 4, stroke_index: 1 },
      { numero: 2, par: 3, stroke_index: 2 },
      { numero: 3, par: null, stroke_index: 3 },
    ])
    expect(scores).toEqual({ '1': 5, '3': 4 })
  })

  it('sin tarjeta, nada', () => {
    expect(tarjetaParaScorecard([], [])).toEqual({ holes: [], scores: {} })
  })
})
