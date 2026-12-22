import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { diasConRespaldo, leerManifiestos } from './manifiestos.mjs'

let raiz
const dia = (d, contenido) => {
  mkdirSync(join(raiz, d), { recursive: true })
  if (contenido !== undefined) writeFileSync(join(raiz, d, '_manifiesto.json'), contenido)
}
beforeEach(() => { raiz = mkdtempSync(join(tmpdir(), 'respaldos-')) })
afterEach(() => { rmSync(raiz, { recursive: true, force: true }) })

describe('leerManifiestos', () => {
  it('ordena por día y salta lo que no es un respaldo o no se puede leer', () => {
    dia('2026-12-22', '{"tablas":{"t.a":{"filas":2}}}')
    dia('2026-12-20', '{"tablas":{"t.a":{"filas":1}}}')
    dia('2026-12-21', '{roto')
    dia('2026-12-23')
    dia('otra-carpeta', '{}')
    expect(leerManifiestos(raiz).map(m => [m.dia, m.tablas['t.a'].filas])).toEqual([['2026-12-20', 1], ['2026-12-22', 2]])
    expect(diasConRespaldo(raiz)).toEqual(['2026-12-20', '2026-12-21', '2026-12-22'])
  })
  it('sin carpeta: vacío', () => {
    expect(leerManifiestos(join(raiz, 'no-existe'))).toEqual([])
  })
})
