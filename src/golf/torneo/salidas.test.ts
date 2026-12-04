import { describe, expect, it } from 'vitest'
import { mismaSalida, seAnotanJuntas } from './salidas'

const T = '2026-12-10T12:00:00+00:00'

describe('mismaSalida', () => {
  it('misma hora conocida: misma salida', () => {
    expect(mismaSalida(T, T)).toBe(true)
  })
  it('horas distintas: salidas distintas', () => {
    expect(mismaSalida(T, '2026-12-10T12:10:00+00:00')).toBe(false)
  })
  it('sin hora (null o undefined) nunca es la misma salida, ni siquiera entre dos sin hora', () => {
    expect(mismaSalida(null, null)).toBe(false)
    expect(mismaSalida(undefined, undefined)).toBe(false)
    expect(mismaSalida(T, null)).toBe(false)
    expect(mismaSalida(null, T)).toBe(false)
  })
})

describe('seAnotanJuntas', () => {
  const base = { teeTime: T, hoyoInicio: 1, holes: 9 }
  it('misma salida y mismos hoyos: juntas', () => {
    expect(seAnotanJuntas(base, { ...base })).toBe(true)
  })
  it('otro hoyo de inicio u otra cantidad de hoyos: separadas', () => {
    expect(seAnotanJuntas(base, { ...base, hoyoInicio: 10 })).toBe(false)
    expect(seAnotanJuntas(base, { ...base, holes: 18 })).toBe(false)
  })
  it('sin hora de salida: separadas', () => {
    expect(seAnotanJuntas({ ...base, teeTime: null }, { ...base, teeTime: null })).toBe(false)
  })
})
