import { describe, it, expect } from 'vitest'
import { teesDeLaFichaFedegolf } from './tees-de-la-ficha'

const tees = [
  { label: 'azul', rating: 71.9, slope: 132 },
  { label: 'rojo', rating: 72.7, slope: 130 },
  { label: 'rojo - caballeros', rating: 72.3, slope: 124 },
  { label: 'dorado', rating: 0, slope: 0 },
]

describe('teesDeLaFichaFedegolf', () => {
  it('ficha VARONES: descarta el rojo (rating de damas copiado) y los tees sin datos', () => {
    const filas = teesDeLaFichaFedegolf('c1', tees, 'masculino')
    expect(filas.map((f) => f.nombre)).toEqual(['azul'])
    expect(filas[0]).toEqual({ course_id: 'c1', nombre: 'azul', slope: 132, rating: 71.9, genero: 'M', fuente: 'fedegolf' })
  })

  it('ficha DAMAS: el rojo se guarda', () => {
    const filas = teesDeLaFichaFedegolf('c2', tees, 'femenino')
    expect(filas.map((f) => [f.nombre, f.genero])).toEqual([['azul', 'F'], ['rojo', 'F'], ['rojo - caballeros', 'F']])
  })
})
