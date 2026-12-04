import { describe, it, expect } from 'vitest'
import { conteoPorLado, ladoDelInscrito, ladosDeLaCopa } from './copa'

const lados = ladosDeLaCopa([{ id: 's', name: 'Senior' }, { id: 'j', name: 'Junior' }])!

describe('ladoDelInscrito y conteoPorLado', () => {
  it('el lado sale de la categoría (Junior = A por orden de nombre)', () => {
    expect(ladoDelInscrito('j', lados)).toBe('A')
    expect(ladoDelInscrito('s', lados)).toBe('B')
    expect(ladoDelInscrito(null, lados)).toBeNull()
    expect(ladoDelInscrito('j', null)).toBeNull()
  })
  it('cuenta por lado y deja fuera a quien no tiene lado', () => {
    const r = conteoPorLado([{ category_id: 'j' }, { category_id: 'j' }, { category_id: 's' }, { category_id: null }], lados)
    expect(r).toEqual([{ lado: 'A', nombre: 'Junior', n: 2 }, { lado: 'B', nombre: 'Senior', n: 1 }])
  })
})
