import { describe, it, expect } from 'vitest'
import { GUION, pasoDelScroll } from './guion'

const VENTANA = 900
const ALTO = VENTANA * 1.8
const en = (x: number) => pasoDelScroll({ top: 56 - x * (ALTO - VENTANA + 56), height: ALTO }, VENTANA)

describe('el guion de «Organiza»', () => {
  it('reparte el recorrido en tres pasos', () => {
    expect([-0.5, 0, 0.29, 0.31, 0.64, 0.66, 1, 1.5].map((x) => en(x).paso)).toEqual([0, 0, 0, 1, 1, 2, 2, 2])
  })
  it('no parte hasta que el bloque entró', () => {
    expect(pasoDelScroll({ top: VENTANA * 0.7, height: ALTO }, VENTANA).visto).toBe(false)
    expect(pasoDelScroll({ top: VENTANA * 0.5, height: ALTO }, VENTANA).visto).toBe(true)
  })
  it('una caja más baja que la ventana no rompe la cuenta', () => {
    expect(pasoDelScroll({ top: 0, height: 100 }, VENTANA).paso).toBe(0)
  })
  it('los cuadros van en orden y son los que el teléfono sabe mostrar: 5 inscritos y 3 fases de la copa', () => {
    for (const ms of Object.values(GUION)) expect([...ms]).toEqual([...ms].sort((a, b) => a - b))
    expect([GUION[1].length, GUION[2].length]).toEqual([4, 2])
  })
})
