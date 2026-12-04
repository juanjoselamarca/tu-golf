import { describe, expect, it } from 'vitest'
import { compararComoElPanel } from './orden-de-grupos'

const ids = (gs: Array<{ id: string; sort_order?: number | null }>) => [...gs].sort(compararComoElPanel).map((g) => g.id)

describe('compararComoElPanel: el orden de `.order(sort_order).order(id)` en memoria', () => {
  it('por sort_order', () => {
    expect(ids([{ id: 'c', sort_order: 2 }, { id: 'a', sort_order: 0 }, { id: 'b', sort_order: 1 }])).toEqual(['a', 'b', 'c'])
  })

  it('sin sort_order va al final, como los NULL de Postgres en orden ascendente (no al principio)', () => {
    expect(ids([{ id: 'x', sort_order: null }, { id: 'y', sort_order: 0 }, { id: 'z' }, { id: 'w', sort_order: 3 }])).toEqual(['y', 'w', 'x', 'z'])
  })

  it('a igual sort_order (grupo borrado y otro creado después) desempata el id', () => {
    expect(ids([{ id: 'g2', sort_order: 1 }, { id: 'g1', sort_order: 1 }, { id: 'g0', sort_order: 0 }])).toEqual(['g0', 'g1', 'g2'])
  })
})
