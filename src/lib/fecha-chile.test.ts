import { describe, it, expect } from 'vitest'
import { fechaCorta, fechaEnPalabras, fechaEnPalabrasEnLaFrase, horaDeSalidaEnChile } from './fecha-chile'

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

describe('fechaCorta', () => {
  it('«sáb 12 dic», como el pie del panel', () => {
    expect(fechaCorta('2026-12-12')).toBe('sáb 12 dic')
    expect(fechaCorta('2026-12-10')).toBe('jue 10 dic')
    expect(fechaCorta('2027-01-03')).toBe('dom 3 ene')
  })
  it('acepta la fecha con hora (se queda con el día escrito)', () => {
    expect(fechaCorta('2026-12-12T23:30:00Z')).toBe('sáb 12 dic')
  })
  it('null si no es una fecha', () => {
    expect(fechaCorta(null)).toBeNull()
    expect(fechaCorta('')).toBeNull()
    expect(fechaCorta('2026-02-30')).toBeNull()
    expect(fechaCorta('12/12/2026')).toBeNull()
  })
})

describe('fechaEnPalabrasEnLaFrase', () => {
  it('sin la coma tras el día, para ir a mitad de frase', () => {
    expect(fechaEnPalabrasEnLaFrase('2026-12-19')).toBe('sábado 19 de diciembre')
    expect(fechaEnPalabrasEnLaFrase('2026-12-16')).toBe('miércoles 16 de diciembre')
  })
  it('fecha inválida: null', () => {
    expect(fechaEnPalabrasEnLaFrase('x')).toBeNull()
    expect(fechaEnPalabrasEnLaFrase(null)).toBeNull()
  })
})

describe('fechaEnPalabrasEnLaFrase con año', () => {
  it('sin la coma tras el día, con el año', () => {
    expect(fechaEnPalabrasEnLaFrase('2027-01-02', true)).toBe('sábado 2 de enero de 2027')
  })
})
