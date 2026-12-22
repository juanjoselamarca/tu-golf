import { describe, it, expect } from 'vitest'
import { costoDe, precioConocido } from './precios-modelos.mjs'

const M = 1_000_000
describe('costoDe', () => {
  it('la relectura de caché se cobra por versión, no por familia', () => {
    const u = { cache_read_input_tokens: M }
    expect(costoDe('claude-fable-5-2', u)).toBeCloseTo(0.2)
    expect(costoDe('claude-fable-5', u)).toBeCloseTo(1)
    expect(costoDe('claude-opus-5-6', u)).toBeCloseTo(0.2)
    expect(costoDe('claude-opus-5', u)).toBeCloseTo(0.5)
  })
  it('la caché de 1 hora cuesta 2× y la de 5 minutos 1,25×', () => {
    expect(costoDe('claude-opus-5-6', { cache_creation_input_tokens: M, cache_creation: { ephemeral_1h_input_tokens: M } })).toBeCloseTo(8)
    expect(costoDe('claude-opus-5-6', { cache_creation_input_tokens: M })).toBeCloseTo(5)
  })
  it('Haiku 5.5 sube de precio sobre 100.000 tokens de contexto', () => {
    expect(costoDe('claude-haiku-5-5', { input_tokens: 100_000 })).toBeCloseTo(0.01)
    expect(costoDe('claude-haiku-5-5', { input_tokens: 200_000 })).toBeCloseTo(0.1)
  })
  it('avisa cuando sale una versión que nadie revisó', () => {
    expect(['claude-opus-5-6', 'claude-fable-5-2', 'claude-haiku-4-5-20251001', 'claude-opus-5-6[1m]'].every(precioConocido)).toBe(true)
    expect(precioConocido('claude-opus-5-7')).toBe(false)
  })
  it('un modelo desconocido no inventa costo', () => expect(costoDe('<synthetic>', { input_tokens: M })).toBe(0))
})
