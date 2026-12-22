import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { estaAbandonado, noHaceFalta, sacarAbandonado, tomarCandado, VARIABLE } from './candado-pesado.mjs'
import { statSync } from 'node:fs'

const nuevoDir = () => path.join(mkdtempSync(path.join(tmpdir(), 'candado-')), 'candado-pesado')

describe('candado del trabajo pesado', () => {
  it('no aplica en CI, en Vercel ni si el padre ya lo tiene', () => {
    expect(noHaceFalta({ CI: 'true' })).toBe(true)
    expect(noHaceFalta({ VERCEL: '1' })).toBe(true)
    expect(noHaceFalta({ [VARIABLE]: 'x' })).toBe(true)
    expect(noHaceFalta({})).toBe(false)
  })

  it('abandonado: dueño muerto, datos ilegibles o más viejo que el tope; vigente si vive y es reciente', () => {
    const ahora = 1_000_000_000
    expect(estaAbandonado(null, ahora)).toBe(true)
    expect(estaAbandonado({ pid: 'x', desde: ahora }, ahora)).toBe(true)
    expect(estaAbandonado({ pid: 1, desde: ahora }, ahora, () => false)).toBe(true)
    expect(estaAbandonado({ pid: 1, desde: ahora - 121 * 60_000 }, ahora, () => true)).toBe(true)
    expect(estaAbandonado({ pid: 1, desde: ahora - 90 * 60_000 }, ahora, () => true)).toBe(false)
    expect(estaAbandonado({ pid: 1, desde: ahora - 5 * 60_000 }, ahora, () => true)).toBe(false)
  })

  it('lo toma, marca al dueño, exporta la variable y al soltarlo desaparece', () => {
    const dir = nuevoDir()
    const env = {}
    const soltar = tomarCandado('prueba', { dir, env, log: () => {} })
    const quien = JSON.parse(readFileSync(path.join(dir, 'quien.json'), 'utf8'))
    expect(quien).toMatchObject({ etiqueta: 'prueba', pid: process.pid })
    expect(env[VARIABLE]).toBe(quien.token)
    soltar()
    expect(existsSync(dir)).toBe(false)
  })

  it('reentrante: con la variable puesta no lo pide ni lo toca', () => {
    const dir = nuevoDir()
    tomarCandado('hijo', { dir, env: { [VARIABLE]: 'del-padre' }, log: () => {} })()
    expect(existsSync(dir)).toBe(false)
  })

  it('libera el de un dueño que ya no corre y lo toma', () => {
    const dir = nuevoDir()
    mkdirSync(dir)
    writeFileSync(path.join(dir, 'quien.json'), JSON.stringify({ etiqueta: 'muerto', pid: 2 ** 22 + 12345, desde: Date.now(), token: 'viejo' }))
    const avisos = []
    const soltar = tomarCandado('nuevo', { dir, env: {}, log: m => avisos.push(m) })
    expect(JSON.parse(readFileSync(path.join(dir, 'quien.json'), 'utf8')).etiqueta).toBe('nuevo')
    expect(avisos.join(' ')).toContain('muerto')
    soltar()
  })

  it('no suelta un candado que ya es de otro', () => {
    const dir = nuevoDir()
    const soltar = tomarCandado('mio', { dir, env: {}, log: () => {} })
    writeFileSync(path.join(dir, 'quien.json'), JSON.stringify({ etiqueta: 'otro', pid: process.pid, desde: Date.now(), token: 'ajeno' }))
    soltar()
    expect(existsSync(dir)).toBe(true)
    rmSync(dir, { recursive: true, force: true })
  })

  it('un directorio sin quien.json más viejo que la gracia se libera (no espera para siempre)', () => {
    const dir = nuevoDir()
    mkdirSync(dir)
    const viejo = new Date(Date.now() - 5 * 60_000)
    utimesSync(dir, viejo, viejo)
    const avisos = []
    const soltar = tomarCandado('tras-huerfano', { dir, env: {}, log: m => avisos.push(m) })
    expect(JSON.parse(readFileSync(path.join(dir, 'quien.json'), 'utf8')).etiqueta).toBe('tras-huerfano')
    expect(avisos.join(' ')).toContain('sin dueño')
    soltar()
    expect(existsSync(dir)).toBe(false)
  })

  it('no saca un candado recreado entre el juicio y el rename aunque el token coincida (otra identidad)', () => {
    const dir = nuevoDir()
    mkdirSync(dir) // recreado por otro proceso: aún sin quien.json (token undefined), pero con otro file ID
    // En NTFS un directorio recreado nunca repite el file ID; en ext4 (CI) el inodo puede reutilizarse al instante,
    // así que la identidad «juzgada» se fabrica distinta para probar la rama en cualquier sistema.
    const otro = statSync(dir, { bigint: true }).ino + 1n
    sacarAbandonado(dir, undefined, otro)
    expect(existsSync(dir)).toBe(true)
    sacarAbandonado(dir, undefined, statSync(dir, { bigint: true }).ino)
    expect(existsSync(dir)).toBe(false)
  })
})
