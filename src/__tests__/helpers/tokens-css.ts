// Lectura de los tokens de color de `globals.css` por tema y contraste WCAG COMPOSITANDO el alpha (un rgba() medido
// contra sí mismo «pasa» siempre). Fuente única para los canarios de contraste.
import { readFileSync } from 'fs'
import { join } from 'path'

const raiz = join(__dirname, '..', '..', '..')
// Sin comentarios: un comentario que nombra un token se leería como su declaración.
const css = readFileSync(join(raiz, 'src', 'app', 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** Cuerpo de un bloque CSS por su selector, contando llaves (el archivo es CRLF y tiene bloques anidados). */
export function cuerpoDeBloque(selector: string): string {
  const escapado = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = css.match(new RegExp(`^${escapado}\\s*\\{`, 'm'))
  if (m?.index === undefined) throw new Error(`No se encontró el bloque ${selector}`)
  const abre = css.indexOf('{', m.index)
  let nivel = 0
  for (let i = abre; i < css.length; i++) {
    if (css[i] === '{') nivel++
    else if (css[i] === '}') {
      nivel--
      if (nivel === 0) return css.slice(abre + 1, i)
    }
  }
  throw new Error(`Bloque ${selector} sin cerrar`)
}

/** Tokens del tema: el claro hereda de :root (los default son los del claro). */
export function bloqueDeTema(tema: 'light' | 'dark'): string {
  const propio = cuerpoDeBloque(`[data-theme="${tema}"]`)
  return tema === 'light' ? `${cuerpoDeBloque(':root')}\n${propio}` : propio
}

/** Valor de un token en un bloque (la última declaración gana, como en CSS). */
export function token(bloque: string, nombre: string): string {
  const todas = [...bloque.matchAll(new RegExp(`${nombre}:\\s*([^;]+);`, 'g'))]
  if (todas.length === 0) throw new Error(`Token ${nombre} no declarado en el bloque`)
  return todas[todas.length - 1][1].trim()
}

export type RGBA = { r: number; g: number; b: number; a: number }

export function parse(color: string): RGBA {
  const hex = color.match(/^#([0-9a-fA-F]{6})$/)
  if (hex) {
    const n = parseInt(hex[1], 16)
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 }
  }
  const rgba = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/)
  if (rgba) return { r: +rgba[1], g: +rgba[2], b: +rgba[3], a: rgba[4] === undefined ? 1 : +rgba[4] }
  throw new Error(`Color no parseable: ${color}`)
}

/** Aplana `encima` (con alpha) sobre `debajo` (opaco). */
export function compositar(encima: RGBA, debajo: RGBA): RGBA {
  return {
    r: encima.r * encima.a + debajo.r * (1 - encima.a),
    g: encima.g * encima.a + debajo.g * (1 - encima.a),
    b: encima.b * encima.a + debajo.b * (1 - encima.a),
    a: 1,
  }
}

function luminancia({ r, g, b }: RGBA): number {
  const f = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

export function contraste(a: RGBA, b: RGBA): number {
  const [hi, lo] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
