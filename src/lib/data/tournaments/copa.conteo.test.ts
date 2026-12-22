import { describe, it, expect } from 'vitest'
import { conteoPorLado, ladoDeLaCategoria, ladosDeLaCopa } from './copa'

const lados = ladosDeLaCopa([{ id: 's', name: 'Senior' }, { id: 'j', name: 'Junior' }])!

describe('ladoDeLaCategoria y conteoPorLado', () => {
  it('el lado sale de la categoría (Junior = A por orden de nombre)', () => {
    expect(ladoDeLaCategoria('j', lados)).toBe('A')
    expect(ladoDeLaCategoria('s', lados)).toBe('B')
    expect(ladoDeLaCategoria(null, lados)).toBeNull()
    expect(ladoDeLaCategoria('j', null)).toBeNull()
  })
  it('cuenta por lado y deja fuera a quien no tiene lado', () => {
    const r = conteoPorLado([{ category_id: 'j' }, { category_id: 'j' }, { category_id: 's' }, { category_id: null }], lados)
    expect(r).toEqual([{ lado: 'A', nombre: 'Junior', n: 2 }, { lado: 'B', nombre: 'Senior', n: 1 }])
  })
})
