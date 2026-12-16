import { describe, it, expect } from 'vitest'
import { COUNTRY_ISO, LATAM } from './paises'

describe('países del widget PGA', () => {
  it('todo país destacado tiene bandera', () => {
    const conBandera = new Set(Object.values(COUNTRY_ISO))
    expect([...LATAM].filter((iso) => !conBandera.has(iso))).toEqual([])
  })
})
