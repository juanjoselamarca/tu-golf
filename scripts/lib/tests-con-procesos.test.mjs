import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { TESTS_CON_PROCESOS } from './tests-con-procesos.mjs'

const RAIZ = process.cwd()
// integration/ y prod/ ya corren aparte y de a un archivo (--no-file-parallelism).
const FUERA = ['node_modules', '.claude', '.next', '.git', 'e2e', join('src', '__tests__', 'integration'), join('src', '__tests__', 'prod')]
const USA_PROCESOS = /from\s+['"](node:)?child_process['"]|require\(\s*['"](node:)?child_process['"]\s*\)/

function testsDe(dir) {
  const salida = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name)
    if (FUERA.includes(relative(RAIZ, ruta))) continue
    if (e.isDirectory()) salida.push(...testsDe(ruta))
    else if (/\.test\.(m?js|ts|tsx)$/.test(e.name)) salida.push(relative(RAIZ, ruta).split(sep).join('/'))
  }
  return salida
}

describe('tests que lanzan procesos: corren aparte (vitest.config.mts, proyecto «procesos»)', () => {
  const todos = [...testsDe(join(RAIZ, 'src')), ...testsDe(join(RAIZ, 'scripts'))]

  it('todo test que importa child_process está en TESTS_CON_PROCESOS', () => {
    const conProcesos = todos.filter(f => USA_PROCESOS.test(readFileSync(join(RAIZ, f), 'utf8'))).sort()
    expect(conProcesos).toEqual([...TESTS_CON_PROCESOS].sort())
  })

  it('la lista no tiene rutas que ya no existen', () => {
    for (const f of TESTS_CON_PROCESOS) expect(todos).toContain(f)
  })
})
