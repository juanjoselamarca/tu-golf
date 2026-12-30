import { describe, expect, it } from 'vitest'
import { destinoAlCrear } from './destino-al-crear'

describe('destinoAlCrear', () => {
  it('anota uno por todos: directo al scorer de grupo', () => {
    expect(destinoAlCrear('ABC', { llevaElScoreDelGrupo: true, unCelularPorEquipo: false, hayGente: true }))
      .toBe('/ronda-libre/ABC/score-grupo')
  })

  it('juega solo: directo a su scorer', () => {
    expect(destinoAlCrear('ABC', { llevaElScoreDelGrupo: false, unCelularPorEquipo: false, hayGente: false }))
      .toBe('/ronda-libre/ABC/score')
  })

  it('cada uno en su celular o un celular por equipo: «Ronda creada», con el link para anotar', () => {
    expect(destinoAlCrear('ABC', { llevaElScoreDelGrupo: false, unCelularPorEquipo: false, hayGente: true })).toBeNull()
    expect(destinoAlCrear('ABC', { llevaElScoreDelGrupo: true, unCelularPorEquipo: true, hayGente: true })).toBeNull()
  })
})
