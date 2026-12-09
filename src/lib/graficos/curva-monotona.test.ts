import { describe, it, expect } from 'vitest'
import { trazoMonotono, type PuntoXY } from './curva-monotona'

/** Evalúa la Bézier cúbica de cada tramo en 50 puntos y devuelve todas las Y. */
function ysDeLaCurva(d: string): number[][] {
  const nums = (s: string) => s.trim().split(/[ ,]+/).map(Number)
  const [inicio, ...tramos] = d.split(' C')
  let [x0, y0] = nums(inicio.slice(1))
  void x0
  return tramos.map((t) => {
    const [, c1y, , c2y, , y3] = nums(t)
    const ys: number[] = []
    for (let k = 0; k <= 50; k++) {
      const u = k / 50
      ys.push((1 - u) ** 3 * y0 + 3 * (1 - u) ** 2 * u * c1y + 3 * (1 - u) * u * u * c2y + u ** 3 * y3)
    }
    y0 = y3
    return ys
  })
}

describe('trazoMonotono', () => {
  it('sin puntos no dibuja nada; con uno, solo se posiciona', () => {
    expect(trazoMonotono([])).toBe('')
    expect(trazoMonotono([{ x: 1, y: 2 }])).toBe('M1,2')
  })

  it('pasa por cada punto', () => {
    const pts: PuntoXY[] = [{ x: 0, y: 10 }, { x: 10, y: 30 }, { x: 20, y: 5 }, { x: 30, y: 25 }]
    const d = trazoMonotono(pts)
    for (const p of pts.slice(1)) expect(d).toContain(`${p.x},${p.y}`)
    expect(d.startsWith('M0,10')).toBe(true)
  })

  it('ningún tramo se pasa del mayor ni del menor de sus dos puntos (no inventa diferenciales)', () => {
    // Serie real de diferenciales (25-sep → 6-dic), en coordenadas de pantalla.
    const difs = [16.78, 11.38, 12.01, 13.88, 10.55, 15.07, 15.07, 14.15, 13.31, 18.49, 18.03, 14.17]
    const pts = difs.map((v, i) => ({ x: i * 30, y: 200 - v * 8 }))
    const tramos = ysDeLaCurva(trazoMonotono(pts))
    tramos.forEach((ys, i) => {
      const lo = Math.min(pts[i].y, pts[i + 1].y) - 0.1
      const hi = Math.max(pts[i].y, pts[i + 1].y) + 0.1
      for (const y of ys) {
        expect(y).toBeGreaterThanOrEqual(lo)
        expect(y).toBeLessThanOrEqual(hi)
      }
    })
  })

  it('un tramo plano queda plano', () => {
    const tramos = ysDeLaCurva(trazoMonotono([{ x: 0, y: 5 }, { x: 10, y: 20 }, { x: 20, y: 20 }, { x: 30, y: 2 }]))
    for (const y of tramos[1]) expect(y).toBeCloseTo(20, 5)
  })
})
