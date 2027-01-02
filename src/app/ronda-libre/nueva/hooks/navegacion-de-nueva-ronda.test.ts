import { describe, it, expect } from 'vitest'
import { alVolver, ATRAS, esHoja, esVista, HOJAS, INICIO, navegar, pasosHasta, type EstadoDeNavegacion, type Vista } from './navegacion-de-nueva-ronda'

const en = (vista: Vista, hoja: EstadoDeNavegacion['hoja'] = null): EstadoDeNavegacion => ({ vista, hoja })
const VISTAS = Object.keys(ATRAS) as Vista[]

describe('navegación de Nueva ronda — atrás', () => {
  it.each<[Vista, Vista | null]>([
    ['paso1', null], ['cancha', 'paso1'], ['mas', 'paso1'], ['timba', 'mas'], ['skins', 'mas'],
    ['paso2', 'paso1'], ['agregar', 'paso2'], ['ficha', 'agregar'],
  ])('desde %s vuelve a %s', (vista, anterior) => {
    expect(alVolver(en(vista))).toEqual(anterior && en(anterior))
  })

  it('la tabla no tiene vistas sin salida: todas llegan al paso 1', () => {
    expect(VISTAS).toHaveLength(8)
    for (const v of VISTAS) expect(v === 'paso1' || pasosHasta(en(v), INICIO) > 0, v).toBe(true)
  })

  it('con una hoja abierta solo la cierra, en cualquier vista', () => {
    for (const v of VISTAS) for (const h of HOJAS) expect(alVolver(en(v, h))).toEqual(en(v))
  })
})

describe('navegación de Nueva ronda — abrir', () => {
  it('cada vista se abre solo desde su anterior', () => {
    for (const desde of VISTAS) for (const a of VISTAS) {
      const estado = en(desde)
      const queda = navegar(estado, { tipo: 'abrir', vista: a })
      if (ATRAS[a] === desde) expect(queda).toEqual(en(a))
      else expect(queda, `${desde} → ${a}`).toBe(estado)
    }
  })

  it('con una hoja abierta no se abre ni otra hoja ni otra vista', () => {
    const estado = en('paso1', 'fecha')
    expect(navegar(estado, { tipo: 'abrir', vista: 'paso2' })).toBe(estado)
    expect(navegar(estado, { tipo: 'abrir-hoja', hoja: 'salida' })).toBe(estado)
  })

  it('la hoja queda sobre la vista en que se abrió', () => {
    expect(navegar(en('paso2'), { tipo: 'abrir-hoja', hoja: 'ficha' })).toEqual(en('paso2', 'ficha'))
  })

  it('el historial manda: va a donde dice, también varias vistas atrás', () => {
    expect(navegar(en('ficha'), { tipo: 'historial', a: INICIO })).toEqual(INICIO)
  })
})

describe('navegación de Nueva ronda — volver varias vistas', () => {
  it.each<[string, EstadoDeNavegacion, Vista, number]>([
    ['el invitado confirmado vuelve a la lista', en('ficha'), 'paso2', 2],
    ['«Listo» de la Timba vuelve al paso 1', en('timba'), 'paso1', 2],
    ['una hoja abierta cuenta como un paso', en('agregar', 'ficha'), 'paso2', 2],
    ['cerrar la hoja de la misma vista', en('paso1', 'fecha'), 'paso1', 1],
    ['ya está ahí', en('paso2'), 'paso2', 0],
    ['no está en el camino de vuelta', en('paso2'), 'cancha', 0],
  ])('%s', (_, estado, destino, pasos) => {
    expect(pasosHasta(estado, en(destino))).toBe(pasos)
  })
})

it('reconoce vistas y hojas, y nada más', () => {
  expect(VISTAS.every(esVista)).toBe(true)
  expect(HOJAS.every(esHoja)).toBe(true)
  for (const x of ['', 'toString', 'otra', null, undefined, 1]) expect([esVista(x), esHoja(x)], String(x)).toEqual([false, false])
})
