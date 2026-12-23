// Qué le hizo a la llave el retiro (WD/DQ) de un jugador: lo que dice el toast del panel (requisito del 4b para el PR 6).
import { describe, it, expect } from 'vitest'
import { efectoDelRetiroEnLaLlave } from './llave'

const c = (ronda: number, a: string | null, b: string | null, ganador: string | null = null, decision: string | null = null) =>
  ({ ronda, a, b, ganador, decision })

describe('efectoDelRetiroEnLaLlave', () => {
  it('el rival pasa por walkover (o retiro): adjudicado, con el rival', () => {
    expect(efectoDelRetiroEnLaLlave([c(1, 'p', 'r', 'r', 'walkover')], 'p')).toEqual({ efecto: 'adjudicado', rival: 'r', decision: 'walkover' })
    expect(efectoDelRetiroEnLaLlave([c(1, 'r', 'p', 'r', 'retiro')], 'p')).toEqual({ efecto: 'adjudicado', rival: 'r', decision: 'retiro' })
  })

  it('pasó con bye y espera rival: su rival pasa cuando exista', () => {
    const cruces = [c(1, 'p', null, 'p', 'bye'), c(1, 'x', 'y'), c(2, 'p', null)]
    expect(efectoDelRetiroEnLaLlave(cruces, 'p')).toEqual({ efecto: 'espera_rival' })
  })

  it('con rival y sin ganador (los dos fuera o no se pudo adjudicar): al comité', () => {
    expect(efectoDelRetiroEnLaLlave([c(1, 'p', 'r')], 'p')).toEqual({ efecto: 'al_comite' })
  })

  it('mira su ÚLTIMO cruce, no el primero', () => {
    const cruces = [c(1, 'p', 'x', 'p', 'jugado'), c(2, 'p', 'r', 'r', 'walkover')]
    expect(efectoDelRetiroEnLaLlave(cruces, 'p')).toEqual({ efecto: 'adjudicado', rival: 'r', decision: 'walkover' })
  })

  it('ya eliminado jugando, campeón o fuera de la llave: el retiro no cambia la llave', () => {
    expect(efectoDelRetiroEnLaLlave([c(1, 'p', 'r', 'r', 'jugado')], 'p')).toBeNull()
    expect(efectoDelRetiroEnLaLlave([c(1, 'p', 'r', 'r', 'desempate')], 'p')).toBeNull()
    expect(efectoDelRetiroEnLaLlave([c(1, 'p', 'r', 'p', 'jugado')], 'p')).toBeNull()
    expect(efectoDelRetiroEnLaLlave([c(1, 'x', 'y')], 'p')).toBeNull()
  })
})
