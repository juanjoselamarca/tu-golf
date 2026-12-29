import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { testsConProcesos, comoGlobLiteral } from './tests-con-procesos.mjs'
import { globSync } from 'tinyglobby' // el mismo motor con que vitest resuelve include/exclude

function repo(archivos) {
  const raiz = mkdtempSync(join(tmpdir(), 'tests-procesos-'))
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(join(raiz, ruta, '..'), { recursive: true })
    writeFileSync(join(raiz, ruta), texto)
  }
  return raiz
}

describe('testsConProcesos: los tests que lanzan procesos corren aparte (proyecto «procesos»)', () => {
  it('detecta el import directo, el indirecto (a cualquier profundidad, también con @/) y deja fuera el puro', () => {
    const raiz = repo({
      'scripts/a.test.mjs': "import { execFileSync } from 'node:child_process'\n",
      'scripts/b.test.mjs': "import { x } from './lib/b.mjs'\n",
      'scripts/lib/b.mjs': "export { y as x } from './c.mjs'\n",
      'scripts/lib/c.mjs': "const { spawnSync } = require('child_process')\n",
      'src/d.test.ts': "import { z } from '@/lib/d'\n",
      'src/lib/d.ts': "import { x } from '../../scripts/lib/b.mjs'\nexport const z = x\n",
      'src/puro.test.ts': "import { p } from './lib/puro'\n",
      'src/lib/puro.ts': "import { readFileSync } from 'node:fs'\nexport const p = 1\n",
      'src/ciclo.test.ts': "import './lib/c1'\n",
      'src/lib/c1.ts': "import './c2'\n",
      'src/lib/c2.ts': "import './c1'\n",
      // ciclo A→B→A con A→C (child_process): el test que importa solo B también lanza
      'scripts/t1.test.mjs': "import './cic/a.mjs'\n",
      'scripts/t2.test.mjs': "import './cic/b.mjs'\n",
      'scripts/cic/a.mjs': "import './b.mjs'\nimport './c.mjs'\n",
      'scripts/cic/b.mjs': "import './a.mjs'\n",
      'scripts/cic/c.mjs': "import { spawn } from 'node:child_process'\n",
      // espejo: el test que entra por el nodo que no lanza ordena primero (no depender del orden de readdir)
      'scripts/t0.test.mjs': "import './cic2/b.mjs'\n",
      'scripts/t9.test.mjs': "import './cic2/a.mjs'\n",
      'scripts/cic2/a.mjs': "import './b.mjs'\nimport './c.mjs'\n",
      'scripts/cic2/b.mjs': "import './a.mjs'\n",
      'scripts/cic2/c.mjs': "import { spawn } from 'node:child_process'\n",
      'src/__tests__/integration/i.test.ts': "import 'node:child_process'\nimport { execFileSync } from 'node:child_process'\n",
    })
    try {
      expect(testsConProcesos(raiz)).toEqual(['scripts/a.test.mjs', 'scripts/b.test.mjs', 'scripts/t0.test.mjs', 'scripts/t1.test.mjs', 'scripts/t2.test.mjs', 'scripts/t9.test.mjs', 'src/d.test.ts'])
    } finally { rmSync(raiz, { recursive: true, force: true }) }
  })

  it('en este repo encuentra los que vencieron en el pre-push (28 y 29-dic-2026)', () => {
    const lista = testsConProcesos()
    for (const f of ['scripts/ceo/__tests__/night.test.mjs', 'scripts/promover-a-produccion.test.mjs',
      'scripts/ceo/__tests__/aviso-sesion.test.mjs', 'src/__tests__/unit/rrss-referencias.test.ts']) expect(lista).toContain(f)
    expect(lista).not.toContain('src/lib/text/contar.test.ts') // puro: sigue en la suite paralela
  })

  it('comoGlobLiteral: una ruta con [slug] o (grupo) calza solo consigo misma', () => {
    const raiz = repo({ 'src/app/torneo/[slug]/(g)/x.test.ts': '', 'src/app/torneo/s/g/x.test.ts': '' })
    try {
      const patron = comoGlobLiteral('src/app/torneo/[slug]/(g)/x.test.ts')
      expect(globSync([patron], { cwd: raiz, expandDirectories: false })).toEqual(['src/app/torneo/[slug]/(g)/x.test.ts'])
      expect(globSync(['src/app/torneo/[slug]/(g)/x.test.ts'], { cwd: raiz, expandDirectories: false })).not.toEqual(['src/app/torneo/[slug]/(g)/x.test.ts']) // sin escapar no calza
    } finally { rmSync(raiz, { recursive: true, force: true }) }
  })
})
