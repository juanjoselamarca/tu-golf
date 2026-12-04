import { describe, it, expect } from 'vitest'
import { COLORES_DEL_DUELO_DE_COPA, EQUIPO_DE_COPA, TEXTO_SOBRE_LADO } from './colores-de-copa'

describe('colores-de-copa (fuente única de los colores de cada equipo)', () => {
  it('solo tokens --copa-* (claro/oscuro los resuelve globals.css), nunca un hex', () => {
    const todos = [
      ...Object.values(EQUIPO_DE_COPA).flatMap(c => Object.values(c)),
      ...Object.values(COLORES_DEL_DUELO_DE_COPA).flatMap(c => Object.values(c)),
      TEXTO_SOBRE_LADO,
    ]
    for (const c of todos) expect(c).toMatch(/^var\(--copa-[a-z-]+\)$/)
  })

  it('el duelo usa el relleno de cada equipo con el texto de la copa encima', () => {
    expect(COLORES_DEL_DUELO_DE_COPA.a).toEqual({ bg: EQUIPO_DE_COPA.A.relleno, fg: TEXTO_SOBRE_LADO })
    expect(COLORES_DEL_DUELO_DE_COPA.b).toEqual({ bg: EQUIPO_DE_COPA.B.relleno, fg: TEXTO_SOBRE_LADO })
  })

  it('cada token existe en globals.css', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync('src/app/globals.css', 'utf8')
    for (const t of ['--copa-a', '--copa-a-texto', '--copa-a-tinte', '--copa-b', '--copa-b-texto', '--copa-b-tinte', '--copa-sobre-lado']) {
      expect(css).toContain(`${t}:`)
    }
  })
})
