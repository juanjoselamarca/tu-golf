import { describe, it, expect } from 'vitest'
import { contarResultadosDeTarjeta, conteoVacio } from './conteo-de-tarjeta'

describe('contarResultadosDeTarjeta', () => {
  it('cuenta contra el par de cada hoyo (albatros = eagle, triple = doble+)', () => {
    expect(contarResultadosDeTarjeta([2, 3, 3, 4, 5, 7], [5, 5, 4, 4, 4, 4])).toEqual({
      eagles: 2, birdies: 1, pars: 1, bogeys: 1, doubles: 1,
    })
  })

  it('par desconocido no cuenta: nunca supone par 4', () => {
    expect(contarResultadosDeTarjeta([3, 4, 5], [null, 4, undefined])).toEqual({ ...conteoVacio(), pars: 1 })
    expect(contarResultadosDeTarjeta([3, 4, 5], null)).toEqual(conteoVacio())
    expect(contarResultadosDeTarjeta([3, 4, 5], [4])).toEqual({ ...conteoVacio(), birdies: 1 })
  })

  it('hoyo estimado no cuenta', () => {
    expect(contarResultadosDeTarjeta([3, 4, 5], [4, 4, 4], { estimados: [0, 2] })).toEqual({ ...conteoVacio(), pars: 1 })
  })

  it('hoyo sin jugar (null, 0, NaN) no cuenta', () => {
    expect(contarResultadosDeTarjeta([null, 0, Number.NaN, 4], [4, 4, 4, 4])).toEqual({ ...conteoVacio(), pars: 1 })
  })

  it('acumula sobre un conteo existente', () => {
    const c = contarResultadosDeTarjeta([3], [4])
    contarResultadosDeTarjeta([4], [4], { acumularEn: c })
    expect(c).toEqual({ ...conteoVacio(), birdies: 1, pars: 1 })
  })
})
