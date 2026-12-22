// @vitest-environment node
/**
 * marketing.css: reglas que jsdom no ve porque no aplica la cascada (reporte
 * 0e732416, Android 15-dic-2026).
 *
 * 1. El chip con el nombre del torneo del widget PGA se llamaba `.tour`, igual que
 *    la sección marfil del home (`.home-mkt .tour{background:var(--paper)}`). La
 *    regla de la sección se le colaba: fondo marfil con letra marfil, un rectángulo
 *    crema tapando el nombre. Ninguna clase del widget puede repetir una clase que
 *    el home pinta fuera de él.
 * 2. `text-overflow: ellipsis` no hace nada en un contenedor flex o grid (el texto
 *    queda en un ítem anónimo): "A. Dumont de" salía cortado sin puntos suspensivos.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const css = readFileSync(path.join(__dirname, 'marketing.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** Reglas planas (selector, cuerpo), incluidas las de dentro de @media. */
function reglas(): Array<{ selector: string; cuerpo: string }> {
  const out: Array<{ selector: string; cuerpo: string }> = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(css))) {
    const selector = m[1].trim().replace(/^@media[^{]*$/, '').trim()
    if (selector) out.push({ selector, cuerpo: m[2] })
  }
  return out
}

const clases = (sel: string) => [...sel.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((x) => x[1])

describe('marketing.css', () => {
  it('ninguna clase del widget PGA choca con una clase que el home pinta fuera del widget', () => {
    const selectores = reglas().flatMap((r) => r.selector.split(',').map((s) => s.trim()))
    const delWidget = new Set(
      selectores.filter((s) => s.includes('.pgalive')).flatMap((s) => clases(s.split('.pgalive')[1] ?? '')),
    )
    const choques = selectores
      .filter((s) => !s.includes('.pgalive'))
      .flatMap((s) => clases(s).filter((c) => c !== 'home-mkt' && delWidget.has(c)).map((c) => `.${c} ← ${s}`))
    expect(choques).toEqual([])
  })

  it('ninguna regla pide puntos suspensivos sobre un contenedor flex o grid (ahí no se dibujan)', () => {
    const malas = reglas()
      .filter((r) => /text-overflow\s*:\s*ellipsis/.test(r.cuerpo) && /display\s*:\s*(inline-)?(flex|grid)/.test(r.cuerpo))
      .map((r) => r.selector)
    expect(malas).toEqual([])
  })

  // Con ~150 filas la barra queda en su largo mínimo: un cuadradito gris suelto en la esquina (reporte 0e732416).
  it('la lista del widget PGA no dibuja barra de scroll', () => {
    expect(css).toMatch(/\.pgalive \.pwin\{[^}]*scrollbar-width:none/)
    expect(css).toMatch(/\.pgalive \.pwin::-webkit-scrollbar\{display:none\}/)
  })
})
