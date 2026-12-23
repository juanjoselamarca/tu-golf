// @vitest-environment jsdom
// Fila del cruce de la llave: el nombre nunca se abrevia ni se corta («J. Undurragɑ» salía abreviado y cortado a 390 px).
// jsdom no hace layout: se simula con un modelo de texto (ancho por letra ∝ tamaño, partido en palabras).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { NombreEnteroDeLaFila, ESCALA_DEL_NOMBRE_ENTERO } from './NombreDeLaFila'

/** Ancho de la columna del nombre (px) y ancho de una letra como fracción del tamaño. */
function layout(columna: number, letra = 0.6) {
  const tam = (el: HTMLElement) => parseFloat(el.style.fontSize) || 16
  const palabras = (el: HTMLElement) => (el.textContent ?? '').split(/\s+/).filter(Boolean).map((p) => p.length * tam(el) * letra)
  const lineas = (el: HTMLElement) => {
    let n = 1, ocupado = 0
    for (const w of palabras(el)) {
      const conEspacio = ocupado === 0 ? w : ocupado + tam(el) * letra + w
      if (conEspacio > columna && ocupado > 0) { n++; ocupado = w } else ocupado = conEspacio
    }
    return n
  }
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(columna)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return Math.max(columna, ...palabras(this))
  })
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return lineas(this) * tam(this) * 1.25
  })
}
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const visible = () => screen.getByTestId('nombre-de-la-fila')
const sinCorte = (el: HTMLElement) => {
  expect(el.style.overflow).not.toBe('hidden')
  expect(el.style.textOverflow).toBe('')
  expect(el.style.webkitLineClamp ?? '').toBe('')
}

describe('NombreEnteroDeLaFila', () => {
  it('cabe a 16 px en 2 líneas: el nombre completo a 16', () => {
    layout(110)
    render(<NombreEnteroDeLaFila nombre="Matías Vial" alinear="left" />)
    expect(visible().textContent).toBe('Matías Vial')
    expect(visible().dataset.tam).toBe('16')
  })

  it('apellido largo que no cabe a 16 (la columna a 390 px): baja a 14, completo y sin cortar', () => {
    // «Undurraga» a 16 px ≈ 86 px > 80; a 14 px ≈ 76 px: cabe.
    layout(80)
    render(<NombreEnteroDeLaFila nombre="Joaquín Undurraga" alinear="right" />)
    expect(visible().textContent).toBe('Joaquín Undurraga')
    expect(visible().dataset.tam).toBe('14')
    sinCorte(visible())
  })

  it('ni a 13 cabe: queda a 13, completo, sin «…» ni tope de líneas', () => {
    layout(60)
    render(<NombreEnteroDeLaFila nombre="Joaquín Undurraga Errázuriz" alinear="left" />)
    expect(visible().textContent).toBe('Joaquín Undurraga Errázuriz')
    expect(visible().dataset.tam).toBe(String(ESCALA_DEL_NOMBRE_ENTERO.at(-1)))
    sinCorte(visible())
  })

  it('parte en palabras, nunca a mitad de palabra', () => {
    layout(80)
    render(<NombreEnteroDeLaFila nombre="Joaquín Undurraga" alinear="left" />)
    expect(visible().style.overflowWrap).toBe('normal')
    expect(visible().style.wordBreak).toBe('normal')
  })

  it('la escala es la de DESIGN.md', () => {
    expect([...ESCALA_DEL_NOMBRE_ENTERO]).toEqual([16, 14, 13])
  })
})
