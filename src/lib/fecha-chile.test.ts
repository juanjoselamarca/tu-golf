import { describe, it, expect } from 'vitest'
import { fechaEnPalabras, horaDeSalidaEnChile } from './fecha-chile'

describe('horaDeSalidaEnChile', () => {
  it('muestra la hora de Chile aunque el instante venga en UTC (verano: UTC−3)', () => {
    expect(horaDeSalidaEnChile('2026-12-10T14:30:00Z')).toBe('11:30')
  })
  it('sin hora o con una inválida → null', () => {
    expect(horaDeSalidaEnChile(null)).toBeNull()
    expect(horaDeSalidaEnChile('no-es-fecha')).toBeNull()
  })
})

describe('fechaEnPalabras', () => {
  it('el día en palabras, sin ambigüedad de mes/día', () => {
    expect(fechaEnPalabras('2026-12-10')).toBe('jueves, 10 de diciembre')
    expect(fechaEnPalabras('2026-12-08', true)).toBe('martes, 8 de diciembre de 2026')
  })
  it('vacía o inválida → null', () => {
    expect(fechaEnPalabras(null)).toBeNull()
    expect(fechaEnPalabras('')).toBeNull()
    expect(fechaEnPalabras('10/12/2026')).toBeNull()
  })
})
