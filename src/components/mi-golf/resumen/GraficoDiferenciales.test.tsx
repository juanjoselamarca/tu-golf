import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GraficoDiferenciales, rotuloDelUltimo, yDelValor } from './GraficoDiferenciales'
import { conDatos } from './__fixtures__/resumen-vm'

// Alto del dibujo (168) menos el margen de las fechas (24): las fechas viven de 144 para abajo.
const LIMITE_FECHAS = 168 - 24 - 4

describe('rotuloDelUltimo', () => {
  it('si la línea baja, va debajo del punto (dentro del área)', () => {
    const y = yDelValor(15, { min: 10, max: 20 })
    expect(rotuloDelUltimo(y, 17, 15)).toEqual({ y: y + 22, abajo: true })
  })

  it('si debajo pisaría las fechas, sube sobre el punto: rango 10–20, último 10.6, anterior 15', () => {
    const y = yDelValor(10.6, { min: 10, max: 20 })
    const r = rotuloDelUltimo(y, 15, 10.6)
    expect(r.abajo).toBe(false)
    expect(r.y).toBe(y - 12)
    expect(r.y).toBeLessThanOrEqual(LIMITE_FECHAS)
  })

  it('si la línea sube, va encima del punto', () => {
    const y = yDelValor(14, { min: 10, max: 20 })
    expect(rotuloDelUltimo(y, 12, 14)).toEqual({ y: y - 12, abajo: false })
  })
})

describe('GraficoDiferenciales', () => {
  it('el índice Golfers+ va como leyenda fuera del dibujo, no dentro del SVG', () => {
    render(<GraficoDiferenciales grafico={conDatos.grafico} tendencia={conDatos.tendencia} />)
    const leyenda = screen.getByText(/^Índice Golfers\+ /)
    expect(leyenda.closest('svg')).toBeNull()
    expect(screen.getByRole('img', { name: /Diferenciales/ }).textContent).not.toMatch(/Índice/)
  })
})
