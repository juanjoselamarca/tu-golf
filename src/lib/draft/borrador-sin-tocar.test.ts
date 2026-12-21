import { describe, it, expect } from 'vitest'
import { borradorSinTocar } from './borrador-sin-tocar'
import { createInitialConfig } from './initial-config'

/** Como vuelve de Postgres: otro orden de llaves y sin las `undefined`. */
const comoDeLaBase = (c: object) => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(c).reverse())))

describe('borradorSinTocar', () => {
  it('recién creado: sí, aunque la base reordene las llaves y la categoría tenga otro id', () => {
    expect(borradorSinTocar(comoDeLaBase(createInitialConfig()))).toBe(true)
  })

  it('en blanco de una versión anterior del schema: sí', () => {
    expect(borradorSinTocar({ ...createInitialConfig(), schema_version: 0 })).toBe(true)
  })

  it('con cualquier dato puesto: no', () => {
    const c = createInitialConfig()
    expect(borradorSinTocar({ ...c, name: 'Copa' })).toBe(false)
    expect(borradorSinTocar({ ...c, modo: 'neto' })).toBe(false)
    expect(borradorSinTocar({ ...c, rounds: [{ ...c.rounds[0], course_id: 'c1' }] })).toBe(false)
    expect(borradorSinTocar({ ...c, categories: [{ ...c.categories[0], name: 'Damas' }] })).toBe(false)
    expect(borradorSinTocar({ ...c, description: 'Traer gorro' })).toBe(false)
  })

  it('sin config o con una que no es objeto: no (nunca se reutiliza algo que no se entiende)', () => {
    for (const v of [null, undefined, '', 3, {}]) expect(borradorSinTocar(v)).toBe(false)
  })
})
