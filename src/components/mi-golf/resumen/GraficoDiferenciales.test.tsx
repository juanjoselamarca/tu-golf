import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GraficoDiferenciales, rotuloDelUltimo, yDelValor } from './GraficoDiferenciales'
import { conDatos } from './__fixtures__/resumen-vm'

// Alto del dibujo (168) menos el margen de las fechas (24): las fechas viven de 144 para abajo.
const LIMITE_FECHAS = 168 - 24 - 4

// Serie en coordenadas del dibujo: x cada 30 px, y según el valor en un rango 10–20.
const R = { min: 10, max: 20 }
const serie = (...valores: number[]) => valores.map((v, i) => ({ x: 30 + i * 30, y: yDelValor(v, R) }))
/** Caja de la cifra (alineada al final, 10 px a la izquierda del último punto). */
const caja = (xy: { x: number; y: number }[], texto: string, y: number) => {
  const x1 = xy[xy.length - 1].x - 10
  return { x0: x1 - texto.length * 8.5, x1, arriba: y - 11, abajo: y + 3 }
}
/** y de la recta entre dos puntos en x. */
const en = (a: { x: number; y: number }, b: { x: number; y: number }, x: number) => a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x)

describe('rotuloDelUltimo', () => {
  it('si la línea baja, va debajo del punto (dentro del área)', () => {
    const xy = serie(17, 15)
    expect(rotuloDelUltimo(xy, '15.0')).toEqual({ y: xy[1].y + 22, abajo: true })
  })

  it('si debajo pisaría las fechas, sube sobre el punto: último 10.6, anterior 15', () => {
    const xy = serie(15, 10.6)
    const r = rotuloDelUltimo(xy, '10.6')
    expect(r.abajo).toBe(false)
    expect(r.y + 3).toBeLessThanOrEqual(LIMITE_FECHAS)
    expect(r.y).toBeLessThan(xy[1].y)
  })

  it('si la línea sube, va encima del punto', () => {
    const xy = serie(12, 14)
    expect(rotuloDelUltimo(xy, '14.0')).toEqual({ y: xy[1].y - 12, abajo: false })
  })

  it('el último es el mínimo tras una caída en picada: la línea no cruza la cifra', () => {
    // 18.6 → 10.9 → 10.6: la caída pasa justo por donde iría la cifra encima del punto.
    const xy = serie(14, 18.6, 10.9, 10.6)
    const r = rotuloDelUltimo(xy, '10.6')
    expect(r.abajo).toBe(false)
    const c = caja(xy, '10.6', r.y)
    // En todo el ancho de la cifra la línea pasa por debajo de su borde inferior.
    for (let x = Math.ceil(c.x0); x <= c.x1; x++) {
      const i = xy.findIndex((p) => p.x >= x)
      const yLinea = en(xy[Math.max(i - 1, 0)], xy[i], x)
      expect(yLinea).toBeGreaterThan(c.abajo)
    }
    expect(c.arriba).toBeGreaterThanOrEqual(0)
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
