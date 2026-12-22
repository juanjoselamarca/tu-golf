import { describe, expect, it } from 'vitest'
import { unoODeLista } from './postgrest-embebido'

describe('unoODeLista', () => {
  it('objeto, lista de uno, lista vacía, null y undefined', () => {
    expect(unoODeLista({ id: 1 })).toEqual({ id: 1 })
    expect(unoODeLista([{ id: 1 }])).toEqual({ id: 1 })
    expect(unoODeLista([])).toBeNull()
    expect(unoODeLista(null)).toBeNull()
    expect(unoODeLista(undefined)).toBeNull()
  })
})
