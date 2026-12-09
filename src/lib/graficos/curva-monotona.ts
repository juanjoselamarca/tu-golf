/**
 * Curva suave que pasa por cada punto sin pasarse de ninguno (interpolación cúbica monótona,
 * Fritsch-Carlson): entre dos datos la línea nunca sube más que el mayor ni baja más que el
 * menor. Un gráfico de diferenciales no puede dibujar un 9 donde el jugador hizo un 11.
 *
 * Pura: recibe coordenadas de pantalla y devuelve el atributo `d` de un `<path>` SVG.
 */
export interface PuntoXY {
  x: number
  y: number
}

const n1 = (v: number) => Number(v.toFixed(1))

export function trazoMonotono(puntos: readonly PuntoXY[]): string {
  if (puntos.length === 0) return ''
  const [p0] = puntos
  if (puntos.length === 1) return `M${n1(p0.x)},${n1(p0.y)}`
  const n = puntos.length
  // Pendiente de cada tramo.
  const d = puntos.slice(0, -1).map((p, i) => (puntos[i + 1].y - p.y) / (puntos[i + 1].x - p.x))
  // Tangente en cada punto: 0 en un pico o valle (así no se pasa), promedio en el resto.
  const m = puntos.map((_, i) => {
    if (i === 0) return d[0]
    if (i === n - 1) return d[n - 2]
    return d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2
  })
  // Fritsch-Carlson: acota las tangentes para que el tramo cúbico siga siendo monótono.
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * d[i]
      m[i + 1] = t * b * d[i]
    }
  }
  let out = `M${n1(p0.x)},${n1(p0.y)}`
  for (let i = 0; i < n - 1; i++) {
    const a = puntos[i]
    const b = puntos[i + 1]
    const h = (b.x - a.x) / 3
    out += ` C${n1(a.x + h)},${n1(a.y + m[i] * h)} ${n1(b.x - h)},${n1(b.y - m[i + 1] * h)} ${n1(b.x)},${n1(b.y)}`
  }
  return out
}
