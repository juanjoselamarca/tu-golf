import { describe, it, expect } from 'vitest'
import { apellidoConCola, nombreCortoDePersona } from './nombre-corto'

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
    // El apellido PATERNO (el mismo del titular), con su partícula: nunca el materno.
    ['Juan Pablo Pérez González', 'J. Pérez'],
    ['Pedro de la Maza', 'P. de la Maza'],
  ])('%s → %s', (completo, corto) => {
    expect(nombreCortoDePersona(completo)).toBe(corto)
  })
  it('un nombre de una palabra (o solo con sufijo) queda igual', () => {
    expect(nombreCortoDePersona('Pancho')).toBe('Pancho')
    expect(nombreCortoDePersona('Pancho Sr.')).toBe('Pancho Sr.')
  })
})

describe('apellidoConCola: el bloque que no se parte al cambiar de línea', () => {
  it.each([
    ['Cristián Ross Sr.', 'Cristián', 'Ross Sr.'],
    ['Jorge Lamarca B.', 'Jorge', 'Lamarca B.'],
    ['Juan José Lamarca', 'Juan José', 'Lamarca'],
    ['J. Lamarca B.', 'J.', 'Lamarca B.'],
    ['Pancho', '', 'Pancho'],
    ['Pancho Sr.', '', 'Pancho Sr.'],
  ])('%s → «%s» + «%s»', (nombre, antes, apellidoYCola) => {
    expect(apellidoConCola(nombre)).toEqual({ antes, apellidoYCola })
  })
})
