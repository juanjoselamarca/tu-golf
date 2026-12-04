import { describe, expect, it } from 'vitest'
import { categoriasDeUnaCopa, categoriasSinCopa, esCopaPorEquipos } from './copa-por-equipos'
import { ladosDeLaCopa } from '@/lib/data/tournaments/copa'

const cat = (id: string, name: string) => ({ id, name })
const nueva = (name: string) => cat(`n-${name}`, name)

describe('esCopaPorEquipos', () => {
  it('match play con exactamente dos categorías', () => {
    expect(esCopaPorEquipos('match_play', [cat('a', 'Junior'), cat('b', 'Senior')])).toBe(true)
  })
  it('una o tres categorías, u otro formato: no', () => {
    expect(esCopaPorEquipos('match_play', [cat('a', 'General')])).toBe(false)
    expect(esCopaPorEquipos('match_play', [cat('a', 'A'), cat('b', 'B'), cat('c', 'C')])).toBe(false)
    expect(esCopaPorEquipos('stroke_play', [cat('a', 'Junior'), cat('b', 'Senior')])).toBe(false)
    expect(esCopaPorEquipos('match_play', null)).toBe(false)
  })
  it('coincide con el motor: lo que el editor llama copa, el motor le encuentra dos lados (y al revés)', () => {
    for (const cats of [[cat('a', 'General')], [cat('a', 'Junior'), cat('b', 'Senior')], [cat('a', 'A'), cat('b', 'B'), cat('c', 'C')]]) {
      expect(esCopaPorEquipos('match_play', cats)).toBe(ladosDeLaCopa(cats) != null)
    }
  })
})

describe('categoriasDeUnaCopa', () => {
  it('sin categorías: crea Equipo 1 y Equipo 2', () => {
    expect(categoriasDeUnaCopa([], nueva).map(c => c.name)).toEqual(['Equipo 1', 'Equipo 2'])
  })
  it('con una: la conserva y agrega Equipo 2', () => {
    expect(categoriasDeUnaCopa([cat('a', 'Junior')], nueva)).toEqual([cat('a', 'Junior'), cat('n-Equipo 2', 'Equipo 2')])
  })
  it('con tres: quedan las dos primeras', () => {
    expect(categoriasDeUnaCopa([cat('a', 'A'), cat('b', 'B'), cat('c', 'C')], nueva).map(c => c.id)).toEqual(['a', 'b'])
  })
})

describe('categoriasSinCopa', () => {
  it('deja una sola: con dos el motor lo seguiría tratando como copa', () => {
    const una = categoriasSinCopa([cat('a', 'Junior'), cat('b', 'Senior')])
    expect(una).toEqual([cat('a', 'Junior')])
    expect(esCopaPorEquipos('match_play', una)).toBe(false)
  })
})
