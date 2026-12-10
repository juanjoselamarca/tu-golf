import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ANCHO_BOTON_FILA, ANCHO_BOTON_FILA_CON_TECLA_EXTRA, DENSIDAD_SCORER } from './scorer-densidad'

const css = readFileSync(path.resolve(__dirname, '../../app/globals.css'), 'utf8')
/** Las variables de un bloque `.scorer-pantalla { … }` (el primero: pantalla alta; el del @media: pantalla baja). */
function bloques(): Record<string, string>[] {
  return [...css.matchAll(/\.scorer-pantalla\s*\{([^}]*)\}/g)]
    .map(m => Object.fromEntries([...m[1].matchAll(/(--scorer-[\w-]+):\s*([^;]+);/g)].map(v => [v[1], v[2].trim()])))
    .filter(b => Object.keys(b).length > 0)
}

describe('DENSIDAD_SCORER (inbox 10-dic: cuatro jugadores sin scroll)', () => {
  it('hay un bloque para pantalla alta y otro para pantalla baja (max-height), con las mismas variables', () => {
    expect(css).toMatch(/@media \(max-height: 720px\)\s*\{\s*\.scorer-pantalla/)
    const [alta, baja] = bloques()
    expect(Object.keys(baja).sort()).toEqual(Object.keys(alta).sort())
  })

  it('cada token apunta a una variable definida, y su respaldo es el valor de pantalla alta', () => {
    const [alta] = bloques()
    for (const valor of Object.values(DENSIDAD_SCORER)) {
      const [, nombre, respaldo] = valor.match(/^var\((--scorer-[\w-]+), ([^)]+)\)$/) ?? []
      expect(alta[nombre]).toBe(respaldo)
    }
  })

  it('el aire se aprieta, el toque no: − / + nunca bajo 48 px (guante)', () => {
    for (const b of bloques()) expect(parseInt(b['--scorer-alto-boton'], 10)).toBeGreaterThanOrEqual(48)
  })

  it('el ancho de − / + en una fila nunca baja de 44 px, ni con la tecla extra del skins', () => {
    expect(parseInt(ANCHO_BOTON_FILA.match(/^clamp\((\d+)px/)?.[1] ?? '0', 10)).toBeGreaterThanOrEqual(44)
    expect(parseInt(ANCHO_BOTON_FILA_CON_TECLA_EXTRA, 10)).toBeGreaterThanOrEqual(44)
  })
})
