import { describe, it, expect } from 'vitest'
import { nombreCortoDePersona } from './nombre-corto'

describe('nombreCortoDePersona: inicial + apellido, sin perder Sr./Jr. ni la inicial del segundo apellido', () => {
  it.each([
    ['Juan José Lamarca', 'J. Lamarca'],
    ['Alberto Chadwick Sr.', 'A. Chadwick Sr.'],
    ['Cristián Ross Sr.', 'C. Ross Sr.'],
    ['Rodrigo Ochagavia Sr.', 'R. Ochagavia Sr.'],
    ['Jorge Lamarca B.', 'J. Lamarca B.'],
    ['Matías Vergara', 'M. Vergara'],
    ['  Toño   Ureta ', 'T. Ureta'],
    ['Álvaro Pérez Jr', 'Á. Pérez Jr'],
  ])('%s → %s', (completo, corto) => {
    expect(nombreCortoDePersona(completo)).toBe(corto)
  })
  it('un nombre de una palabra (o solo con sufijo) queda igual', () => {
    expect(nombreCortoDePersona('Pancho')).toBe('Pancho')
    expect(nombreCortoDePersona('Pancho Sr.')).toBe('Pancho Sr.')
  })
})
