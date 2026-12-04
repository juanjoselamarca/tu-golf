import { describe, expect, it } from 'vitest'
import { lineaDeNombresDeLaPareja, nombresSinApellidoComun } from './nombres-de-la-pareja'

describe('nombres de la pareja bajo su apellido', () => {
  it('padre e hijo con el mismo apellido: los nombres de pila (también con dos apellidos y acentos)', () => {
    expect(lineaDeNombresDeLaPareja(['Juan José Lamarca', 'Tomás Lamarca'])).toBe('Juan José · Tomás')
    expect(nombresSinApellidoComun(['Juan José Lamarca Ruiz', 'Tomás LAMARCA Pérez'])).toEqual(['Juan José', 'Tomás'])
    expect(nombresSinApellidoComun(['Max Undurraga', 'Pedro Úndurraga'])).toEqual(['Max', 'Pedro'])
  })
  it('sin apellido común, o con un nombre de una palabra: los nombres completos', () => {
    expect(nombresSinApellidoComun(['Juan Pérez', 'Pedro Soto'])).toEqual(['Juan Pérez', 'Pedro Soto'])
    expect(nombresSinApellidoComun(['Juan', 'Pedro Juan'])).toEqual(['Juan', 'Pedro Juan'])
    expect(nombresSinApellidoComun(['Juan José', 'José Pérez'])).toEqual(['Juan José', 'José Pérez'])
  })
  it('un solo integrante: su nombre tal cual', () => {
    expect(lineaDeNombresDeLaPareja(['Juan Lamarca'])).toBe('Juan Lamarca')
    expect(lineaDeNombresDeLaPareja([])).toBe('')
  })
})
