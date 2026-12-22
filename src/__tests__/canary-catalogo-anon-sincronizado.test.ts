import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// La lista del catálogo que anon puede leer sin filtro vive en dos lugares que corren en momentos distintos: el
// canario de prod (src/__tests__/prod/rls-public-read.test.ts, después de migrar) y la prueba SQL de cada PR
// (scripts/ci/pruebas-sql/anon-permisos-tabla.sql). Este test exige que digan lo mismo.
const raiz = process.cwd()
const leer = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8')
const nombres = (bloque: string) => [...bloque.matchAll(/'([a-z_]+)'/g)].map(m => m[1]).sort()

describe('catálogo que anon lee sin filtro', () => {
  it('la prueba SQL de cada PR y el canario de prod usan la misma lista', () => {
    const ts = leer('src/__tests__/prod/rls-public-read.test.ts').match(/const CATALOG_TABLES = \[([\s\S]*?)\]/)
    const sql = leer('scripts/ci/pruebas-sql/anon-permisos-tabla.sql').match(/catalogo text\[\] := ARRAY\[([\s\S]*?)\]/)
    expect(ts).not.toBeNull()
    expect(sql).not.toBeNull()
    expect(nombres(sql![1])).toEqual(nombres(ts![1]))
    expect(nombres(ts![1]).length).toBeGreaterThan(5)
  })
})
