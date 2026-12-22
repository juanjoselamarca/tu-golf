import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ANON_COLUMNS } from './helpers/migration-sql'

// Las listas de lo que anon puede leer sin filtro (catálogo y vistas públicas) viven en dos lugares que corren en momentos distintos: el
// canario de prod (src/__tests__/prod/rls-public-read.test.ts, después de migrar) y la prueba SQL de cada PR
// (scripts/ci/pruebas-sql/anon-permisos-tabla.sql). Este test exige que digan lo mismo.
const raiz = process.cwd()
const leer = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8')
const nombres = (bloque: string) => [...bloque.matchAll(/'([a-z0-9_]+)'/g)].map(m => m[1]).sort()

describe('tablas que anon lee sin filtro', () => {
  it('la prueba SQL de cada PR y el canario de prod usan la misma lista', () => {
    const ts = leer('src/__tests__/prod/rls-public-read.test.ts').match(/const CATALOG_TABLES = \[([\s\S]*?)\]/)
    const sql = leer('scripts/ci/pruebas-sql/anon-permisos-tabla.sql').match(/catalogo text\[\] := ARRAY\[([\s\S]*?)\]/)
    expect(ts).not.toBeNull()
    expect(sql).not.toBeNull()
    expect(nombres(sql![1])).toEqual(nombres(ts![1]))
    expect(nombres(ts![1]).length).toBeGreaterThan(5)
  })

  it('la prueba SQL usa las mismas vistas públicas que ANON_COLUMNS', () => {
    const sql = leer('scripts/ci/pruebas-sql/anon-permisos-tabla.sql').match(/vistas text\[\] := ARRAY\[([\s\S]*?)\]/)
    expect(sql).not.toBeNull()
    expect(nombres(sql![1])).toEqual(Object.keys(ANON_COLUMNS).sort())
    // El canario de prod tiene que seguir sacando sus vistas de ANON_COLUMNS: si cambia de fuente, esto avisa.
    expect(leer('src/__tests__/prod/rls-public-read.test.ts')).toContain('const PUBLIC_VIEW_TABLES = Object.keys(ANON_COLUMNS)')
  })
})
