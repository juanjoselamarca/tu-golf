import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NombreDeLaFila } from './NombreDeLaFila'

/** Simula el layout de la copia invisible: `lineas` de alto y si alguna palabra se sale del ancho. */
function layout({ lineas, palabraSeSale = false }: { lineas: number; palabraSeSale?: boolean }) {
  const linea = 15 * 1.25
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(120)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(palabraSeSale ? 140 : 120)
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(linea * lineas)
}
afterEach(() => vi.restoreAllMocks())

const visible = () => screen.getByTestId('nombre-de-la-fila')

describe('NombreDeLaFila: máximo 2 líneas y nunca media palabra (inbox 10-dic)', () => {
  it('cabe en 2 líneas: el nombre completo, sin cortar palabras', () => {
    layout({ lineas: 2 })
    render(<NombreDeLaFila nombre="Juan José Lamarca" alinear="left" style={{ fontSize: '15px' }} />)
    expect(visible().textContent).toBe('Juan José Lamarca')
    expect(visible().style.overflowWrap).toBe('normal')
    expect(visible().style.wordBreak).toBe('normal')
  })
  it('necesita 3 líneas: la forma corta, con el completo como título', () => {
    layout({ lineas: 3 })
    render(<NombreDeLaFila nombre="Juan José Lamarca" alinear="left" style={{ fontSize: '15px' }} />)
    expect(visible().textContent).toBe('J. Lamarca')
    expect(visible().getAttribute('title')).toBe('Juan José Lamarca')
  })
  it('una palabra no cabe en el ancho («Chadwic / k»): la forma corta conserva el Sr.', () => {
    layout({ lineas: 2, palabraSeSale: true })
    render(<NombreDeLaFila nombre="Alberto Chadwick Sr." alinear="right" style={{ fontSize: '15px' }} />)
    expect(visible().textContent).toBe('A. Chadwick Sr.')
  })
  it('2 líneas con la C del capitán (el sello agranda la línea 1 px): sigue el nombre completo', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(98)
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(98)
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(39)
    render(<NombreDeLaFila nombre="Cristián Ross Sr." marca={<i>C</i>} alinear="right" style={{ fontSize: '15px' }} />)
    expect(visible().textContent).toBe('Cristián Ross Sr.\u00A0C')
  })
  it('ni la forma corta cabe a lo ancho, con C: solo la última palabra va pegada a la C (con espacio duro)', () => {
    layout({ lineas: 2, palabraSeSale: true })
    render(<NombreDeLaFila nombre="Alberto Chadwick Sr." marca={<i>C</i>} alinear="right" style={{ fontSize: '15px' }} />)
    expect(visible().textContent).toBe('A. Chadwick Sr. C')
    const nowrap = Array.from(visible().querySelectorAll('span')).find((s) => s.style.whiteSpace === 'nowrap')
    expect(nowrap?.textContent).toBe('Sr. C')
  })
  it('sin layout (alto 0): queda el nombre completo', () => {
    render(<NombreDeLaFila nombre="Juan José Lamarca" alinear="left" style={{ fontSize: '15px' }} />)
    expect(visible().textContent).toBe('Juan José Lamarca')
  })
  it.each([
    ['Cristián Ross Sr.', true, 'Ross Sr.'],
    ['Jorge Lamarca B.', false, 'Lamarca B.'],
  ])('%s: apellido + cola (+ C) en un bloque que no se parte (marca: %s)', (nombre, conC, bloque) => {
    render(<NombreDeLaFila nombre={nombre} marca={conC ? <i data-testid="c">C</i> : undefined} alinear="left" style={{ fontSize: '15px' }} />)
    const nowrap = Array.from(visible().querySelectorAll('span')).find((s) => s.style.whiteSpace === 'nowrap')
    expect(nowrap?.textContent).toBe(conC ? `${bloque}\u00A0C` : bloque)
  })
})
