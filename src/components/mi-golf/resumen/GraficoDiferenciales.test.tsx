import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GraficoDiferenciales, coordenadasDelGrafico, rotuloDelUltimo } from './GraficoDiferenciales'
import { conDatos } from './__fixtures__/resumen-vm'

// Las fechas (13 px) tienen su baseline en 164: su borde de arriba anda por 154; la cifra deja 3 px de aire.
const LIMITE_FECHAS = 168 - 4 - 10 - 3

const R = { min: 10, max: 20 }
const ANCHO_CARACTER = 8.5
type P = { x: number; y: number }
/** y de la línea (tramos rectos) en x. */
function yDeLaLinea(xy: P[], x: number): number {
  const i = Math.max(1, xy.findIndex((p) => p.x >= x))
  const a = xy[i - 1], b = xy[i]
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x)
}
/** Lo que se afirma de cualquier rótulo: no lo cruza la línea, no pisa fechas ni borde, y queda cerca de su punto. */
function verificar(xy: P[], texto: string) {
  const r = rotuloDelUltimo(xy, texto)
  const u = xy[xy.length - 1]
  const arriba = r.y - 11, abajo = r.y + 3
  const x0 = r.x - texto.length * ANCHO_CARACTER
  for (let x = Math.max(Math.ceil(x0), xy[0].x); x <= Math.min(r.x, u.x); x++) {
    const yl = yDeLaLinea(xy, x)
    expect(yl < arriba || yl > abajo, `la línea cruza la cifra en x=${x}`).toBe(true)
  }
  expect(arriba).toBeGreaterThanOrEqual(0)
  expect(abajo).toBeLessThanOrEqual(LIMITE_FECHAS)
  return { r, distancia: Math.abs(r.y - u.y) }
}

describe('rotuloDelUltimo', () => {
  it('matriz anterior × último (rango 10–20): nunca lo cruza la línea y queda a ≤ 36 px de su punto', () => {
    const valores = [10.2, 11, 12.5, 14, 15.5, 17, 18.5, 19.5]
    for (const previo of [12, 15, 19.5]) {
      for (const anterior of valores) {
        for (const ultimo of valores) {
          const xy = coordenadasDelGrafico([14, 16, 13, 15, 12, 17, 14, 15, previo, anterior, ultimo], R)
          const texto = ultimo.toFixed(1)
          const { distancia } = verificar(xy, texto)
          expect(distancia, `previo ${previo}, anterior ${anterior}, último ${ultimo}`).toBeLessThanOrEqual(36)
        }
      }
    }
  })

  it('pico → piso (19.5 → 10.2): la cifra al lado del punto, no encima del pico', () => {
    const xy = coordenadasDelGrafico([14, 16, 13, 15, 12, 17, 14, 15, 13, 19.5, 10.2], R)
    const { r, distancia } = verificar(xy, '10.2')
    expect(distancia).toBeLessThanOrEqual(12)
    expect(r.y).toBeGreaterThan(xy[9].y + 20)
  })

  it('caída suave al mínimo (18.6 → 10.9 → 10.6): encima y pegada al punto', () => {
    const xy = coordenadasDelGrafico([14, 16, 13, 15, 12, 17, 14, 15, 18.6, 10.9, 10.6], R)
    const { distancia } = verificar(xy, '10.6')
    expect(distancia).toBeLessThanOrEqual(12)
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
