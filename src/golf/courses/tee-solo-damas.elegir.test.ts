import { describe, expect, it } from 'vitest'
import { elegirTeePorNombre } from './tee-solo-damas'

// Rescate #918: la elección no depende del orden en que la base devuelve las filas.
describe('elegirTeePorNombre', () => {
  const t = (nombre: string, id: string) => ({ nombre, genero: 'M', id })

  it('el exacto le gana al que empieza igual, en cualquier orden', () => {
    expect(elegirTeePorNombre([t('green-damas', '1'), t('green', '2')], 'green')?.id).toBe('2')
    expect(elegirTeePorNombre([t('green', '2'), t('green-damas', '1')], 'green')?.id).toBe('2')
  })

  it('el buscado y el guardado se comparan sin espacios ni mayúsculas', () => {
    expect(elegirTeePorNombre([t('green - damas', '1'), t('Green ', '2')], ' GREEN ')?.id).toBe('2')
  })

  it('dos exactos que solo difieren en mayúsculas: siempre el mismo, en cualquier orden', () => {
    const a = elegirTeePorNombre([t('green', 'min'), t('Green', 'may')], 'green')?.id
    const b = elegirTeePorNombre([t('Green', 'may'), t('green', 'min')], 'green')?.id
    expect(a).toBe(b)
  })

  it('sin exacto, el primero por nombre; sin candidatos, null', () => {
    expect(elegirTeePorNombre([t('negro - b', 'b'), t('negro - a', 'a')], 'negro')?.id).toBe('a')
    expect(elegirTeePorNombre([t('azul', 'x')], 'dorado')).toBeNull()
  })
})

describe('elegirTeePorNombre — sin nombre', () => {
  it('un tee vacío o de solo espacios no elige ninguno (el prefijo vacío calzaría con todos)', () => {
    const tees = [{ nombre: 'amarillo' }, { nombre: 'azul' }]
    expect(elegirTeePorNombre(tees, '')).toBeNull()
    expect(elegirTeePorNombre(tees, '   ')).toBeNull()
  })
})
