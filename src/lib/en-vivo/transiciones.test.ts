import { describe, expect, it } from 'vitest'
import { actualizacionAnimable, easeOutCubico, flechaDelGwi, sentidoDelCambio, valorQueCorre } from './transiciones'

describe('transiciones del en vivo', () => {
  it('ease-out cúbico como el mockup: 0 → 0, 1 → 1, rápido al principio', () => {
    expect(easeOutCubico(0)).toBe(0)
    expect(easeOutCubico(1)).toBe(1)
    expect(easeOutCubico(0.5)).toBeCloseTo(0.875, 10)
    expect(easeOutCubico(2)).toBe(1)
    expect(easeOutCubico(Number.NaN)).toBe(1)
  })
  it('la cifra que corre termina exacto en el valor nuevo', () => {
    expect(valorQueCorre(21, 29, 0)).toBe(21)
    expect(valorQueCorre(21, 29, 1)).toBe(29)
    expect(valorQueCorre(56, 44, 0.5)).toBe(46)
  })
  it('flechas: ▲ verde subió, ▼ roja bajó, nada si no cambió', () => {
    expect(flechaDelGwi(sentidoDelCambio(21, 29))).toMatchObject({ simbolo: '▲', texto: 'subió', color: 'var(--gwi-sube)' })
    expect(flechaDelGwi(sentidoDelCambio(56, 44))).toMatchObject({ simbolo: '▼', texto: 'bajó', color: 'var(--gwi-baja)' })
    expect(flechaDelGwi(sentidoDelCambio(5, 5))).toBeNull()
    expect(flechaDelGwi(sentidoDelCambio(null, 5))).toBeNull()
  })
  it('animable: nunca la primera, ni al ponerse al día, ni tras un hueco largo', () => {
    const base = { primera: false, ponerseAlDia: false, huecoMs: 15_000, intervaloMs: 15_000 }
    expect(actualizacionAnimable(base)).toBe(true)
    expect(actualizacionAnimable({ ...base, primera: true })).toBe(false)
    expect(actualizacionAnimable({ ...base, ponerseAlDia: true })).toBe(false)
    expect(actualizacionAnimable({ ...base, huecoMs: 30_000 })).toBe(true)
    expect(actualizacionAnimable({ ...base, huecoMs: 40_000 })).toBe(false)
    expect(actualizacionAnimable({ ...base, huecoMs: Number.NaN })).toBe(false)
  })
})
