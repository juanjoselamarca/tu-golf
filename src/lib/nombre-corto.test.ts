import { describe, it, expect } from 'vitest'
import { apellidoConCola } from './nombre-corto'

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
