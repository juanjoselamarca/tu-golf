import { describe, expect, it } from 'vitest'
import { laCartaDeVaronesSirve, type CartaParaComparar } from './carta-de-varones'

const hoyos = (pares: number[]) => pares.map((par, i) => ({ numero: i + 1, par }))
const DAMAS: CartaParaComparar = { parTotal: 8, hoyos: hoyos([4, 4]), tees: [{ nombre: 'rojo', genero: 'F', rating: 74.8, slope: 131 }] }
const VARONES: CartaParaComparar = { parTotal: 8, hoyos: hoyos([4, 4]), tees: [
  { nombre: 'blanco', genero: 'M', rating: 71.2, slope: 128 }, { nombre: 'rojo', genero: 'M', rating: 69, slope: 120 },
] }

describe('laCartaDeVaronesSirve', () => {
  it('la carta de damas solo publica el Rojo y la hermana es la misma cancha con tees de varones', () => {
    expect(laCartaDeVaronesSirve(DAMAS, VARONES)).toBe(true)
    // El orden en que la base entrega los hoyos no cuenta.
    expect(laCartaDeVaronesSirve({ ...DAMAS, hoyos: [...hoyos([4, 4])].reverse() }, VARONES)).toBe(true)
  })
  it('no, si la carta de damas ya tiene un tee para él', () => {
    expect(laCartaDeVaronesSirve({ ...DAMAS, tees: [...DAMAS.tees, { nombre: 'blanco', genero: 'F', rating: 76, slope: 135 }] }, VARONES)).toBe(false)
  })
  it('no, si cambia el par (El Alba: 70 y 68) o el par de un hoyo (Papudo)', () => {
    expect(laCartaDeVaronesSirve({ ...DAMAS, parTotal: 9 }, VARONES)).toBe(false)
    expect(laCartaDeVaronesSirve({ ...DAMAS, hoyos: hoyos([3, 5]) }, VARONES)).toBe(false)
    expect(laCartaDeVaronesSirve({ ...DAMAS, hoyos: hoyos([4]) }, VARONES)).toBe(false)
  })
  it('no, si no hay con qué comparar: fichas sin hoyos, sin par total o con un hoyo sin par, aunque estén iguales', () => {
    const iguales = (c: Partial<CartaParaComparar>) => laCartaDeVaronesSirve({ ...DAMAS, ...c }, { ...VARONES, ...c })
    expect(iguales({ hoyos: [] })).toBe(false)
    expect(iguales({ parTotal: null })).toBe(false)
    expect(iguales({ hoyos: [{ numero: 1, par: 4 }, { numero: 2, par: null }] })).toBe(false)
    // Una sola de las dos sin hoyos, o con menos.
    expect(laCartaDeVaronesSirve(DAMAS, { ...VARONES, hoyos: [] })).toBe(false)
    expect(laCartaDeVaronesSirve(DAMAS, { ...VARONES, hoyos: hoyos([4]) })).toBe(false)
  })
  it('no, si la hermana no tiene un tee de varones con rating y slope, o trae otro Rojo para la dama', () => {
    expect(laCartaDeVaronesSirve(DAMAS, { ...VARONES, tees: [{ nombre: 'blanco', genero: 'M', rating: null, slope: 128 }] })).toBe(false)
    expect(laCartaDeVaronesSirve(DAMAS, { ...VARONES, tees: [{ nombre: 'rojo', genero: 'M', rating: 69, slope: 120 }] })).toBe(false)
    expect(laCartaDeVaronesSirve(DAMAS, { ...VARONES, tees: [...VARONES.tees, { nombre: 'rojo', genero: 'F', rating: 70, slope: 110 }] })).toBe(false)
  })
})
