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

// Antes de iniciar, si alguien de la llave armada deja de estar aprobado (se retira), re-armar basta: la llave nueva
// sale con los aprobados de ahora y el inicio queda libre. No hace falta «desarmar».
describe('retiro antes de iniciar: re-armar lo resuelve', async () => {
  const { armarLlave, filasDeLaLlave, motivoDeLaLlaveParaIniciar, sembrarPorIndice } = await import('./llave')
  const armada = (ids: string[]) => {
    const filas = filasDeLaLlave(armarLlave(ids))
    const grupos = filas.filter((f) => f.ronda === 1 && f.a && f.b).map((f, i) => ({ id: `g${i}`, nombre: `Match ${i + 1}`, jugadores: [f.a as string, f.b as string] }))
    let i = 0
    const cruces = filas.map((f) => ({ ...f, groupId: f.ronda === 1 && f.a && f.b ? `g${i++}` : null }))
    return { cruces, grupos }
  }
  const todos = ['p1', 'p2', 'p3', 'p4'].map((id, k) => ({ id, nombre: id, indice: k }))
  it('con la llave vieja el inicio pide re-armar; con la re-armada, no', () => {
    const vieja = armada(sembrarPorIndice(todos).map((p) => p.id))
    const aprobados = todos.filter((p) => p.id !== 'p3')
    expect(motivoDeLaLlaveParaIniciar(vieja.cruces, aprobados, vieja.grupos)).toMatch(/Vuelve a armarla/)
    const nueva = armada(sembrarPorIndice(aprobados).map((p) => p.id))
    expect(motivoDeLaLlaveParaIniciar(nueva.cruces, aprobados, nueva.grupos)).toBeNull()
  })
})
