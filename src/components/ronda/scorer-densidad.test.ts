import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ANCHO_BOTON_FILA, ANCHO_BOTON_FILA_CON_TECLA_EXTRA, DENSIDAD_SCORER, FILAS_QUE_ESCONDEN_LINEA_EXTRA } from './scorer-densidad'

const css = readFileSync(path.resolve(__dirname, '../../app/globals.css'), 'utf8')
/** Las variables de un bloque `.scorer-pantalla { … }` (el primero: pantalla alta; el del @media: pantalla baja). */
function bloques(): Record<string, string>[] {
  return [...css.matchAll(/\.scorer-pantalla\s*\{([^}]*)\}/g)]
    .map(m => Object.fromEntries([...m[1].matchAll(/(--scorer-[\w-]+):\s*([^;]+);/g)].map(v => [v[1], v[2].trim()])))
    .filter(b => Object.keys(b).length > 0)
}

describe('DENSIDAD_SCORER (inbox 10-dic: cuatro jugadores sin scroll)', () => {
  it('hay un bloque para pantalla alta y otro para pantalla baja (max-height), con las mismas variables (salvo la línea extra)', () => {
    expect(css).toMatch(/@media \(max-height: 720px\)\s*\{\s*\.scorer-pantalla/)
    const [alta, baja] = bloques()
    expect(Object.keys(baja).sort()).toEqual(Object.keys(alta).filter(k => k !== '--scorer-linea-extra').sort())
  })

  // Fable 10-dic P2: con 2 o 3 jugadores el gross de stroke play neto cabe aunque la pantalla sea baja; se esconde solo
  // con 4 filas o más (la lista lleva `data-muchas-filas`) y pantalla baja.
  it('la línea extra se esconde solo en pantalla baja y con muchas filas', () => {
    expect(bloques()[1]['--scorer-linea-extra']).toBeUndefined()
    const media = css.slice(css.indexOf('@media (max-height: 720px)'))
    expect(media).toMatch(/^@media \(max-height: 720px\)\s*\{\s*\.scorer-pantalla\s*\{[^}]*\}\s*[^}]*\.scorer-pantalla \[data-muchas-filas\]\s*\{\s*--scorer-linea-extra: none;\s*\}\s*\}/)
    expect(css.match(/--scorer-linea-extra: none/g)).toHaveLength(1)
    expect(FILAS_QUE_ESCONDEN_LINEA_EXTRA).toBe(4)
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
