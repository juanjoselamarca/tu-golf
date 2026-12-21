import { describe, it, expect } from 'vitest'
import { COUNTRY_ISO, LATAM } from './paises'

describe('países del widget PGA', () => {
  it('todo país destacado tiene bandera', () => {
    const conBandera = new Set(Object.values(COUNTRY_ISO))
    expect([...LATAM].filter((iso) => !conBandera.has(iso))).toEqual([])
  })

  // Nombres tal como los manda ESPN (flag.alt) en 10 torneos del PGA Tour 2026, consultados el 15-dic-2026.
  it('todo país visto en ESPN durante 2026 tiene bandera', () => {
    const vistos = ['Argentina', 'Australia', 'Austria', 'Belgium', 'Canada', 'Chile', 'China', 'Chinese Taipei', 'Colombia',
      'Czechia', 'Denmark', 'Dominican Republic', 'England', 'Fiji', 'Finland', 'France', 'Germany', 'Iceland', 'Ireland',
      'Italy', 'Japan', 'Mexico', 'Netherlands', 'New Zealand', 'Northern Ireland', 'Norway', 'Philippines', 'Poland',
      'Portugal', 'Puerto Rico', 'Scotland', 'South Africa', 'South Korea', 'Spain', 'Sweden', 'Switzerland', 'Thailand',
      'USA', 'United Arab Emirates', 'Venezuela', 'Zimbabwe']
    expect(vistos.filter((p) => !COUNTRY_ISO[p])).toEqual([])
  })
})
