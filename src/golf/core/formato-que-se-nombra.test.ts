import { describe, expect, it } from 'vitest'
import { formatLabel, formatoQueSeNombra } from './rules'

describe('formatoQueSeNombra: el formato que se dice junto a una ronda del historial', () => {
  it('stroke play o sin formato no se nombra (es lo de siempre)', () => {
    expect(formatoQueSeNombra('stroke_play', 'gross')).toBeNull()
    expect(formatoQueSeNombra('stroke_play', 'neto')).toBeNull()
    expect(formatoQueSeNombra(null)).toBeNull()
    expect(formatoQueSeNombra(undefined, 'neto')).toBeNull()
    expect(formatoQueSeNombra('')).toBeNull()
  })

  it('cualquier otro formato se nombra con formatLabel (la misma etiqueta del resto de la app)', () => {
    for (const [f, m] of [['scramble', 'gross'], ['match_play', null], ['stableford', 'neto'], ['fourball', 'neto']] as const) {
      expect(formatoQueSeNombra(f, m)).toBe(formatLabel(f, m))
      expect(formatoQueSeNombra(f, m)).toBeTruthy()
    }
  })
})
