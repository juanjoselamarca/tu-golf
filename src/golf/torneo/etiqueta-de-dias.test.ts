import { describe, it, expect } from 'vitest'
import { etiquetaDeDias } from './etiqueta-de-dias'

describe('etiquetaDeDias', () => {
  it('Hoy, Mañana, En N días / Faltan N días', () => {
    expect(etiquetaDeDias(0)).toBe('Hoy')
    expect(etiquetaDeDias(1)).toBe('Mañana')
    expect(etiquetaDeDias(5)).toBe('En 5 días')
    expect(etiquetaDeDias(5, 'faltan')).toBe('Faltan 5 días')
    expect(etiquetaDeDias(1, 'faltan')).toBe('Mañana')
  })

  it('sin fecha o fecha pasada: null (nunca «Hoy»)', () => {
    expect(etiquetaDeDias(null)).toBeNull()
    expect(etiquetaDeDias(undefined)).toBeNull()
    expect(etiquetaDeDias(-1)).toBeNull()
    expect(etiquetaDeDias(Number.NaN)).toBeNull()
  })
})
