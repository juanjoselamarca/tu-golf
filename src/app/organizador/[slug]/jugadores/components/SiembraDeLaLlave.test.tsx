// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ListaDeLaSiembra } from './SiembraDeLaLlave'

afterEach(cleanup)

describe('ListaDeLaSiembra', () => {
  it('el índice va con un decimal fijo, como en el resto de la app («11.0», no «11»); sin dato, «--»', () => {
    render(<ListaDeLaSiembra jugadores={[
      { id: 'a', nombre: 'Joaquín Undurraga', indice: 11, status: 'approved' },
      { id: 'b', nombre: 'Tomás Errázuriz', indice: 2.4, status: 'approved' },
      { id: 'c', nombre: 'Sin Índice', indice: null, status: 'approved' },
    ]} />)
    const filas = screen.getAllByTestId('siembra-fila')
    expect(filas[0].textContent).toContain('11.0')
    expect(filas[1].textContent).toContain('2.4')
    expect(filas[2].textContent).toContain('--')
  })
  it('el nombre nunca se corta con «…»', () => {
    render(<ListaDeLaSiembra jugadores={[{ id: 'a', nombre: 'Joaquín Undurraga Errázuriz', indice: 11, status: 'approved' }]} />)
    const nombre = screen.getByText('Joaquín Undurraga Errázuriz')
    expect(nombre.style.textOverflow).toBe('')
    expect(nombre.style.whiteSpace).toBe('')
  })
})
