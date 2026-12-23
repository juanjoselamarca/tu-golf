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

  it('a ningún tamaño cabe en 2 líneas: el mayor en que ninguna palabra desborda y que no usa más líneas que a 13', () => {
    // A 110 px: 3 líneas a 16, 14 y 13 (bajar no ahorra líneas) y cada palabra cabe a 16 → se queda a 16.
    layout(110)
    render(<NombreEnteroDeLaFila nombre="José Tomás Undurraga Errázuriz" alinear="left" />)
    expect(visible().textContent).toBe('José Tomás Undurraga Errázuriz')
    expect(visible().dataset.tam).toBe('16')
    sinCorte(visible())
  })

  it('a ningún tamaño cabe en 2 líneas y a 16 una palabra desborda: baja solo hasta donde cabe la palabra', () => {
    // A 76 px: «Undurraga» desborda a 16 (≈86) y cabe a 14 (≈75,6); a 14 y a 13 son 4 líneas → 14.
    layout(76)
    render(<NombreEnteroDeLaFila nombre="José Tomás Undurraga Errázuriz" alinear="right" />)
    expect(visible().dataset.tam).toBe('14')
  })

  it('a ningún tamaño cabe en 2 líneas pero a 13 ahorra una línea: 13', () => {
    // A 80 px: a 14 «José Tomás» no cabe en una línea (4 líneas); a 13 sí (3 líneas).
    layout(80)
    render(<NombreEnteroDeLaFila nombre="José Tomás Undurraga Errázuriz" alinear="left" />)
    expect(visible().dataset.tam).toBe('13')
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

describe('NombreEnteroDeLaFila: el paso de la fila (simetría)', () => {
  it('con `paso` de la fila más chico, se muestra a ese tamaño aunque el suyo quepa a 16; avisa su propio paso', () => {
    layout(110)
    const onPaso = vi.fn()
    render(<NombreEnteroDeLaFila nombre="Matías Vial" alinear="left" paso={1} onPaso={onPaso} />)
    expect(visible().dataset.tam).toBe('14')
    expect(onPaso).toHaveBeenLastCalledWith(0)
  })

  it('nunca más grande que el suyo: `paso` 0 de la fila no agranda un nombre que solo cabe a 14', () => {
    layout(80)
    render(<NombreEnteroDeLaFila nombre="Joaquín Undurraga" alinear="left" paso={0} />)
    expect(visible().dataset.tam).toBe('14')
  })

  it('cambiar el peso (pasa a ir arriba, negrita) vuelve a medir', () => {
    layout(110)
    const onPaso = vi.fn()
    const { rerender } = render(<NombreEnteroDeLaFila nombre="Matías Vial" alinear="left" style={{ fontWeight: 500 }} onPaso={onPaso} />)
    const antes = onPaso.mock.calls.length
    rerender(<NombreEnteroDeLaFila nombre="Matías Vial" alinear="left" style={{ fontWeight: 700 }} onPaso={onPaso} />)
    expect(onPaso.mock.calls.length).toBeGreaterThan(antes)
  })
})
