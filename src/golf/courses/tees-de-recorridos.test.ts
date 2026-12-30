import { describe, expect, it } from 'vitest'
import { colorDeTee, teeEsDeLosRecorridos, teeSugerido, teesDeLosRecorridos } from './tees-de-recorridos'

// Nombres reales del catálogo de prod (26-oct-2026).
const ROCAS = ['azul_azul_blanca', 'azul_roja_azul', 'azul_roja_blanca', 'blanco_azul_blanca', 'blanco_roja_azul', 'blanco_roja_blanca', 'rojo_roja_azul']
  .map(nombre => ({ nombre }))
const MARBELLA = ['azul_andes pro_pacifico norte', 'blanco_andes pro_pacifico norte', 'blanco_pacifico norte_pacifico sur']
  .map(nombre => ({ nombre }))

describe('teeEsDeLosRecorridos', () => {
  it('reconoce la combinación sin importar el orden del nombre ni el de la elección', () => {
    // "roja_azul" no está en orden alfabético: la clave ordenada lo perdía.
    expect(teeEsDeLosRecorridos('blanco_roja_azul', ['Roja', 'Azul'])).toBe(true)
    expect(teeEsDeLosRecorridos('blanco_roja_azul', ['Azul', 'Roja'])).toBe(true)
    expect(teeEsDeLosRecorridos('blanco_roja_blanca', ['Azul', 'Roja'])).toBe(false)
  })

  it('soporta recorridos con espacio', () => {
    expect(teeEsDeLosRecorridos('azul_andes pro_pacifico norte', ['Pacifico Norte', 'Andes Pro'])).toBe(true)
    expect(teeEsDeLosRecorridos('azul_andes pro_pacifico norte', ['Pacifico Sur', 'Andes Pro'])).toBe(false)
  })

  it('no confunde un recorrido que contiene al otro', () => {
    // Con `includes` "pacifico norte_pacifico sur" contenía "norte_pacifico".
    expect(teeEsDeLosRecorridos('blanco_pacifico norte_pacifico sur', ['norte', 'pacifico'])).toBe(false)
  })

  it('sin recorridos elegidos no filtra', () => {
    expect(teeEsDeLosRecorridos('blanco', [])).toBe(true)
  })

  it('con un solo nueve, el tee es de una combinación que lo incluye (el recorrido «Azul» no es el color azul)', () => {
    expect(teeEsDeLosRecorridos('blanco_roja_azul', ['Roja'])).toBe(true)
    expect(teeEsDeLosRecorridos('blanco_azul_blanca', ['Roja'])).toBe(false)
    expect(teeEsDeLosRecorridos('azul_roja_blanca', ['Azul'])).toBe(false)
    expect(teeEsDeLosRecorridos('azul_andes pro_pacifico norte', ['Pacifico Norte'])).toBe(true)
    expect(teeEsDeLosRecorridos('blanco', ['Roja'])).toBe(false)
  })

  it('el mismo nueve dos veces no es una combinación', () => {
    expect(teeEsDeLosRecorridos('blanco_roja_azul', ['Roja', 'Roja'])).toBe(false)
  })

  it('un tee sin recorridos no es de ninguna combinación', () => {
    expect(teeEsDeLosRecorridos('blanco', ['Roja', 'Azul'])).toBe(false)
  })
})

describe('teesDeLosRecorridos', () => {
  it('deja sólo los tees de la combinación', () => {
    expect(teesDeLosRecorridos(ROCAS, ['Roja', 'Azul']).map(t => t.nombre))
      .toEqual(['azul_roja_azul', 'blanco_roja_azul', 'rojo_roja_azul'])
  })

  it('con un solo nueve, un tee por color: los de otro nueve quedan fuera', () => {
    expect(teesDeLosRecorridos(ROCAS, ['Blanca']).map(t => t.nombre))
      .toEqual(['azul_azul_blanca', 'blanco_azul_blanca'])
    expect(teesDeLosRecorridos(ROCAS, ['Roja']).map(t => colorDeTee(t.nombre))).toEqual(['azul', 'blanco', 'rojo'])
  })

  it('pasar de 18 (Roja + Azul) a 9 en Blanca: el tee de antes ya no vale y se queda el mismo color de Blanca', () => {
    expect(teeSugerido(ROCAS, ['Blanca'], 'azul_roja_azul', 'M')).toBe('azul_azul_blanca')
  })

  it('con un solo nueve, un tee del mismo color pasa al que muestra la lista (es el mismo tee de ese nueve)', () => {
    const roja = teesDeLosRecorridos(ROCAS, ['Roja']).map(t => t.nombre)
    const sugerido = teeSugerido(ROCAS, ['Roja'], 'azul_roja_blanca', 'M')
    expect(sugerido).toBe('azul_roja_azul')
    expect(roja).toContain(sugerido)
  })

  it('si la combinación no tiene tees publicados devuelve todos', () => {
    expect(teesDeLosRecorridos(ROCAS, ['Roja', 'Verde'])).toHaveLength(ROCAS.length)
  })
})

describe('teeSugerido', () => {
  it('a un varón nunca le sugiere el rojo (solo de damas); si él ya lo eligió, se respeta', () => {
    const soloRojoYAzul = [{ nombre: 'Rojo' }, { nombre: 'Azul' }]
    expect(teeSugerido(soloRojoYAzul, [], null, 'M')).toBe('azul')
    // Un rojo que él ELIGIÓ sigue su color al cambiar de combinación (el filtro de género es solo para heredar).
    expect(teeSugerido(soloRojoYAzul, [], 'rojo_x', 'M')).toBe('rojo')
    expect(teeSugerido(ROCAS, ['Roja', 'Azul'], 'rojo_roja_blanca', 'M')).toBe('rojo_roja_azul')
    expect(teeSugerido([{ nombre: 'Rojo' }], [], 'blanco', 'M')).toBeNull()
    expect(teeSugerido(soloRojoYAzul, [], 'rojo', 'M')).toBe('rojo')
    // Dama o sin género: como siempre (el primero publicado).
    expect(teeSugerido(soloRojoYAzul, [], null, 'F')).toBe('rojo')
    expect(teeSugerido(soloRojoYAzul, [], null)).toBe('rojo')
  })

  it('mantiene el tee actual si sigue disponible (repetir ronda no lo pisa)', () => {
    expect(teeSugerido([{ nombre: 'Azul' }, { nombre: 'Blanco' }], [], 'azul')).toBe('azul')
  })

  it('al cambiar de combinación conserva el color', () => {
    expect(teeSugerido(ROCAS, ['Roja', 'Blanca'], 'azul_roja_azul')).toBe('azul_roja_blanca')
    expect(teeSugerido(MARBELLA, ['Pacifico Sur', 'Pacifico Norte'], 'blanco_andes pro_pacifico norte'))
      .toBe('blanco_pacifico norte_pacifico sur')
  })

  it('un tee genérico de la ronda anterior encuentra su color en la combinación', () => {
    expect(teeSugerido(ROCAS, ['Azul', 'Roja'], 'azul')).toBe('azul_roja_azul')
  })

  it('sin tee actual válido sugiere blanco y, si no hay, el primero', () => {
    expect(teeSugerido(ROCAS, ['Azul', 'Roja'], null)).toBe('blanco_roja_azul')
    expect(teeSugerido([{ nombre: 'Negras' }, { nombre: 'Rojo' }], [], 'dorado')).toBe('negras')
  })

  it('sin tees publicados devuelve null para que el caller conserve lo suyo', () => {
    expect(teeSugerido([], [], 'azul')).toBeNull()
  })
})

describe('colorDeTee', () => {
  it('extrae el color', () => {
    expect(colorDeTee('Blanco_norte_sur')).toBe('blanco')
    expect(colorDeTee('Negras')).toBe('negras')
  })
})
