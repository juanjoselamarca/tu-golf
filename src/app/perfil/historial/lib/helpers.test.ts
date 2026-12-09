import { describe, it, expect } from 'vitest'
import { computeStats } from './helpers'

describe('computeStats (historial)', () => {
  it('sin pares: total sí, vs par y conteo no (nunca supone par 4)', () => {
    const s = computeStats([3, 4, 5, null])
    expect(s?.total).toBe(12)
    expect(s?.overUnder).toBeNull()
    expect(s?.conteo).toBeNull()
    expect(s?.holePars).toBeNull()
  })

  it('con pares: vs par sobre los hoyos jugados y conteo de la fuente única', () => {
    const s = computeStats([3, 4, 6, null], [4, 4, 4, 5])
    expect(s?.overUnder).toBe(1)
    expect(s?.parJugado).toBe(12)
    expect(s?.conteo).toEqual({ eagles: 0, birdies: 1, pars: 1, bogeys: 0, doubles: 1 })
  })

  it('un hoyo jugado sin par anula el vs par', () => {
    expect(computeStats([4, 4], [4])?.overUnder).toBeNull()
    expect(computeStats([4, 4], [4])?.parJugado).toBeNull()
  })

  it('sin golpes: null', () => {
    expect(computeStats([null, null])).toBeNull()
    expect(computeStats(null, [4, 4])).toBeNull()
    expect(computeStats(undefined)).toBeNull()
  })
})
