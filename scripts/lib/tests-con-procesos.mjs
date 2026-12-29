/**
 * Tests que lanzan procesos reales (git, node): los que importan node:child_process, o un módulo local que lo importa
 * (a cualquier profundidad). En la suite paralela compiten con ~1.400 archivos y se vuelven más de 10 veces más lentos
 * hasta vencer su timeout: night.test.mjs tarda 8 s solo y pasó los 120 s en el pre-push; también vencieron
 * promover-a-produccion, aviso-sesion y rrss-referencias (28 y 29-dic-2026). vitest.config.mts los corre en el proyecto
 * «procesos», después de «unit» y de a un archivo.
 *
 * Se detectan solos para que no haya una lista que olvidar. Es un superconjunto: entra también el que importa un módulo
 * que lanza procesos aunque el test no llame a esa función. Es lo seguro (de a uno suman ~6 s), y uno de menos tumba el
 * pre-push.
 *
 * No ve: `require('./x')` relativo, `import()` con template literal, alias distintos de `@/` (hoy no hay otros en
 * tsconfig) ni paquetes que lanzan procesos (execa, zx, cross-spawn). Hoy ningún test los usa; un test así sigue en «unit» como antes (riesgo de timeout, no de no correr).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, dirname, resolve, sep } from 'node:path'

// integration/ y prod/ tienen su propio proyecto y ya corren de a un archivo.
const CARPETAS_FUERA = new Set(['node_modules', '.claude', '.next', '.git', 'e2e', 'integration', 'prod'])
const USA_CHILD_PROCESS = /\bfrom\s+['"](?:node:)?child_process['"]|\brequire\(\s*['"](?:node:)?child_process['"]\s*\)|\bimport\(\s*['"](?:node:)?child_process['"]\s*\)/
// Imports y re-exports locales: relativos o con el alias @/ (src/).
const IMPORT_LOCAL = /\b(?:from|import)\s*\(?\s*['"]((?:\.{1,2}|@)\/[^'"]+)['"]/g
const EXTENSIONES = ['', '.ts', '.tsx', '.mjs', '.js', '/index.ts', '/index.tsx', '/index.mjs', '/index.js']

function esArchivo(ruta) {
  try { return statSync(ruta).isFile() } catch { return false }
}

function resolverImport(desde, spec, raiz) {
  const base = spec.startsWith('@/') ? join(raiz, 'src', spec.slice(2)) : resolve(dirname(desde), spec)
  for (const ext of EXTENSIONES) if (esArchivo(base + ext)) return base + ext
  return null
}

function archivosDeTest(dir) {
  const salida = []
  let entradas
  try { entradas = readdirSync(dir, { withFileTypes: true }) } catch { return salida }
  for (const e of entradas) {
    const ruta = join(dir, e.name)
    if (e.isDirectory()) { if (!CARPETAS_FUERA.has(e.name)) salida.push(...archivosDeTest(ruta)) }
    else if (/\.test\.(?:m?js|tsx?)$/.test(e.name)) salida.push(ruta)
  }
  return salida
}

/** Una ruta como glob literal: `[slug]`, `(grupo)` y `{a,b}` son sintaxis de glob en include/exclude de vitest. */
export function comoGlobLiteral(ruta) {
  return ruta.replace(/[[\]{}()*?!]/g, '\\$&')
}

/** Rutas relativas a `raiz` (con /) de los tests de src/ y scripts/ que lanzan procesos, ordenadas. */
export function testsConProcesos(raiz = process.cwd()) {
  // Grafo de imports desde los tests (cada archivo se lee una vez) y propagación hacia atrás desde los que importan
  // child_process: lineal y correcta con ciclos de imports, que un DFS con memo resuelve mal (o en tiempo exponencial).
  const tests = [...archivosDeTest(join(raiz, 'src')), ...archivosDeTest(join(raiz, 'scripts'))]
  const quienesLoImportan = new Map() // archivo → archivos que lo importan
  const lanzan = new Set()
  const pendientes = [...tests]
  const vistos = new Set(tests)
  while (pendientes.length) {
    const archivo = pendientes.pop()
    let texto = ''
    try { texto = readFileSync(archivo, 'utf8') } catch { /* sin leer: no lanza */ }
    if (USA_CHILD_PROCESS.test(texto)) lanzan.add(archivo)
    for (const m of texto.matchAll(IMPORT_LOCAL)) {
      const dep = resolverImport(archivo, m[1], raiz)
      if (!dep) continue
      if (!quienesLoImportan.has(dep)) quienesLoImportan.set(dep, [])
      quienesLoImportan.get(dep).push(archivo)
      if (!vistos.has(dep)) { vistos.add(dep); pendientes.push(dep) }
    }
  }
  const porRevisar = [...lanzan]
  while (porRevisar.length) {
    for (const importador of quienesLoImportan.get(porRevisar.pop()) ?? []) {
      if (!lanzan.has(importador)) { lanzan.add(importador); porRevisar.push(importador) }
    }
  }
  return tests
    .filter(f => lanzan.has(f))
    .map(f => relative(raiz, f).split(sep).join('/'))
    .sort()
}
