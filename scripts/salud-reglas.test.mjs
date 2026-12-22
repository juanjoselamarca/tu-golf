import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { rutasCitadas, versionesDeModelo, revisarRepo, revisarMemoria, revisionVencida } from './salud-reglas.mjs'

describe('reglas del repo', () => {
  it('ninguna regla cita un archivo que no existe ni fija una versión de modelo', () => {
    expect(revisarRepo(process.cwd())).toEqual([])
  })
  it('reconoce rutas y salta patrones y lo marcado como inexistente', () => {
    expect(rutasCitadas('ver `src/a.ts` y `docs/<x>.md` y `src/**`\n`src/b.ts` (ya no existe)')).toEqual(['src/a.ts'])
  })
  it('ve la ruta dentro de un comando', () => {
    expect(rutasCitadas('correr `node --env-file=.env.local scripts/no-existe.mjs <archivo>`')).toEqual(['scripts/no-existe.mjs'])
  })
  it('las rutas dinámicas de Next también se revisan', () => {
    expect(rutasCitadas('`src/app/x/[id]/page.tsx`')).toEqual(['src/app/x/[id]/page.tsx'])
  })
  it('detecta versiones escritas a mano', () => {
    expect(versionesDeModelo('Corre en Fable 5.1, no en Opus')).toEqual(['Fable 5.1'])
  })
})

describe('memoria', () => {
  let dir
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memoria-')) })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('avisa de memorias sin índice, enlaces rotos y pendientes en capas', () => {
    fs.writeFileSync(path.join(dir, 'MEMORY.md'), '- [a](a.md) · [b](b.md)')
    fs.writeFileSync(path.join(dir, 'a.md'), 'x')
    fs.writeFileSync(path.join(dir, 'suelta.md'), 'x')
    fs.writeFileSync(path.join(dir, 'project_pendientes_proxima_sesion.md'), 'x\n'.repeat(40))
    const h = revisarMemoria(dir).join('\n')
    expect(h).toContain('2 memorias sin índice')
    expect(h).toContain('enlaces rotos en el índice: b.md')
    expect(h).toContain('40 líneas')
  })
  it('sin memoria (CI, otra máquina) no reclama nada', () => {
    expect(revisarMemoria(path.join(dir, 'no-existe'))).toEqual([])
  })
})

describe('revisión mensual', () => {
  it('vence a los 35 días', () => {
    const doc = 'Última revisión: 2026-12-22'
    expect(revisionVencida(doc, new Date('2027-01-20T12:00:00'))).toBeNull()
    expect(revisionVencida(doc, new Date('2027-02-01T12:00:00'))).toContain('sin hacerse')
  })
})
