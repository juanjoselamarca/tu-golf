import { describe, it, expect } from 'vitest'
import { textosDeHoyosEstimados } from './textos-hoyos-estimados'

describe('textosDeHoyosEstimados', () => {
  it('uno', () => {
    expect(textosDeHoyosEstimados(1)).toEqual({
      titulo: 'Hoyo estimado',
      explicacion: 'Un hoyo que no terminaste o no jugaste. Para tu índice cuentan con la regla WHS.',
    })
  })
  it('varios', () => {
    expect(textosDeHoyosEstimados(3)).toEqual({
      titulo: '3 hoyos estimados',
      explicacion: 'Hoyos que no terminaste o no jugaste. Para tu índice cuentan con la regla WHS.',
    })
  })
})
