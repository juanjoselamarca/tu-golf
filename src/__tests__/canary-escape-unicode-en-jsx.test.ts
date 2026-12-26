import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

/**
 * En texto JSX `\u25B6` no es un escape: se ve tal cual en pantalla. Pasó en la cinta de eventos de `/leaderboard`
 * en escritorio. Se mira el árbol y no el texto del archivo: dentro de un string de JS el escape sí funciona.
 */
function escapesEnTextoJsx(codigo: string): string[] {
  const hallados: string[] = []
  const visitar = (n: ts.Node) => {
    if (ts.isJsxText(n) && /\\u[0-9a-fA-F]{4}/.test(n.text)) hallados.push(n.text.trim())
    ts.forEachChild(n, visitar)
  }
  visitar(ts.createSourceFile('x.tsx', codigo, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX))
  return hallados
}

describe('escapes unicode en texto JSX', () => {
  it('el detector distingue texto JSX de un string', () => {
    expect(escapesEnTextoJsx('const a = <p>\\u25B6 x</p>')).toHaveLength(1)
    expect(escapesEnTextoJsx("const a = <p>{'\\u25B6'} x</p>")).toEqual([])
  })

  it('/leaderboard no muestra el escape literal', () => {
    expect(escapesEnTextoJsx(readFileSync('src/app/leaderboard/page.tsx', 'utf8'))).toEqual([])
  })
})
