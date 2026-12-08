import { describe, expect, it } from 'vitest'
import { clave, esConjuncionDeApellidos, esParticulaDeApellido } from './particulas-de-apellido'

describe('particulas-de-apellido', () => {
  it('clave quita tildes, diéresis, la virgulilla de la ñ y las mayúsculas', () => {
    expect(clave('Martín')).toBe('martin')
    expect(clave('ECHEVERRÍA')).toBe('echeverria')
    expect(clave('Güemes')).toBe('guemes')
    expect(clave('Peña')).toBe('pena')
  })
  it('partículas y conjunciones se reconocen sin importar tildes ni mayúsculas', () => {
    expect(esParticulaDeApellido('SAN')).toBe(true)
    expect(esParticulaDeApellido('Dél')).toBe(true)
    expect(esParticulaDeApellido('Martín')).toBe(false)
    expect(esConjuncionDeApellidos('Y')).toBe(true)
    expect(esConjuncionDeApellidos('de')).toBe(false)
  })
})
