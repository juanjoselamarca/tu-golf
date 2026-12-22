import { describe, it, expect } from 'vitest'
import { columnaDeYardajeDelTee, emparejarTee, teePorColumna, teesParaGuardar, yardasDelHoyo } from './columna-de-yardaje'

describe('columnaDeYardajeDelTee', () => {
  it('dorado y amarillo no tienen columna: nunca pisan al blanco', () => {
    for (const n of ['Gold', 'Dorado', 'Dorado Damas', 'dorada', 'Yellow', 'Amarillo', 'Gold Championship']) {
      expect(columnaDeYardajeDelTee(n)).toBeNull()
    }
  })
  it('los cuatro colores con columna, en inglés y español', () => {
    expect(['White', 'Blanco', 'Blancas'].map(columnaDeYardajeDelTee)).toEqual(Array(3).fill('yardaje_blanco'))
    expect(['Black', 'Negras', 'Championship'].map(columnaDeYardajeDelTee)).toEqual(Array(3).fill('yardaje_negras'))
    expect(['Blue', 'Azul'].map(columnaDeYardajeDelTee)).toEqual(Array(2).fill('yardaje_azul'))
    expect(['Red', 'Rojo', 'Rojas', 'Ladies'].map(columnaDeYardajeDelTee)).toEqual(Array(4).fill('yardaje_rojo'))
  })
  it('un color desconocido no tiene columna', () => {
    expect(columnaDeYardajeDelTee('Verde')).toBeNull()
  })
})

describe('tees combinados y repetidos', () => {
  it('un tee de dos colores no tiene columna: pisaría las yardas del de un color', () => {
    for (const n of ['Blue/White', 'Red/White', 'Blanco-Rojo', 'Blue Championship']) expect(columnaDeYardajeDelTee(n)).toBeNull()
    expect(columnaDeYardajeDelTee('White Ladies')).toBe('yardaje_blanco')
  })
  const t = (tee_name: string, yardas = 0) => ({ tee_name, holes: [{ yardage: yardas }] })
  const guardar = (tees: { male?: ReturnType<typeof t>[]; female?: ReturnType<typeof t>[] }) => {
    const avisos: string[] = []
    return { avisos, guardados: teesParaGuardar(tees, (a) => avisos.push(a)).map((g) => [g.tee.tee_name, g.nombre, g.genero]) }
  }
  it('el blanco de damas no pisa al de varones: se guarda el primero y se avisa', () => {
    const { guardados, avisos } = guardar({ male: [t('White'), t('Blue')], female: [t('White')] })
    expect(guardados).toEqual([['White', 'blanco', 'M'], ['Blue', 'azul', 'M']])
    expect(avisos).toHaveLength(1)
    expect(avisos[0]).toContain('«White» (F)')
  })
  it('el rojo de varones se descarta sin quitarle el lugar al de damas', () => {
    expect(guardar({ male: [t('Red')], female: [t('Red'), t('Ladies')] }).guardados).toEqual([['Red', 'rojo', 'F']])
    expect(guardar({ female: [t('White')] }).guardados).toEqual([['White', 'blanco', 'F']])
    expect(guardar({}).guardados).toEqual([])
  })
  it('dos tees con la misma columna: valen las yardas del primero', () => {
    const avisos: string[] = []
    const porColumna = teePorColumna([t('Black', 410), t('Tiger', 440), t('White', 380), t('Gold', 350)], (a) => avisos.push(a))
    expect(yardasDelHoyo(porColumna, 0)).toEqual({ yardaje_negras: 410, yardaje_blanco: 380 })
    expect(yardasDelHoyo(porColumna, 1)).toEqual({})
    expect(avisos).toHaveLength(1)
    expect(avisos[0]).toContain('«Tiger»')
  })
})

describe('emparejarTee', () => {
  const blanco = { id: 'b', nombre: 'blanco' }
  it('el dorado de la API va con el dorado de la base', () => {
    expect(emparejarTee([blanco, { id: 'd', nombre: 'dorado' }], { tee_name: 'Gold' })).toBe('d')
  })
  it('sin dorado en la base, no cae en el blanco ni en otro tee sin columna', () => {
    expect(emparejarTee([blanco, { id: 'v', nombre: 'verde' }], { tee_name: 'Gold' })).toBeNull()
  })
  it('el nombre exacto gana al contenido, venga antes o después', () => {
    const damas = { id: 'dd', nombre: 'dorado damas' }
    const dorado = { id: 'd', nombre: 'dorado' }
    expect(emparejarTee([damas, dorado], { tee_name: 'Gold' })).toBe('d')
    expect(emparejarTee([dorado, damas], { tee_name: 'Gold' })).toBe('d')
    expect(emparejarTee([{ id: 'gd', nombre: 'green-damas' }, { id: 'g', nombre: 'green' }], { tee_name: 'Green' })).toBe('g')
    expect(emparejarTee([damas], { tee_name: 'Gold' })).toBe('dd')
  })
  it('amarillo y dorado son tees distintos', () => {
    expect(emparejarTee([{ id: 'd', nombre: 'dorado' }], { tee_name: 'Yellow' })).toBeNull()
    expect(emparejarTee([{ id: 'a', nombre: 'amarillo-damas' }], { tee_name: 'Yellow' })).toBe('a')
  })
  it('por color cuando el nombre no calza', () => {
    expect(emparejarTee([blanco, { id: 'n', nombre: 'negras' }], { tee_name: 'Tiger' })).toBe('n')
  })
})
