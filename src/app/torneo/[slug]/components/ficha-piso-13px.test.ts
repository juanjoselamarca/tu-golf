import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * DESIGN.md §4: piso absoluto 13 px. La ficha del torneo (/torneo/<slug>) es lo primero que abre quien recibe el
 * link. QA design 9-dic (LB-44/LB-45): la tabla iba con encabezados de 10 px; el podio, los resultados, los
 * retirados, los equipos y los grupos, con rótulos mono de 10–12 px en mayúsculas. Rescate de #1050 (22-dic).
 */
/** Todos los componentes de la ficha, no una lista: un archivo nuevo en `components/` queda cubierto solo. */
function componentes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(dir, e.name)
    if (e.isDirectory()) return componentes(ruta)
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [ruta] : []
  })
}

const FICHA = join(__dirname, '..')
const SRC = join(FICHA, '..', '..', '..')
const ARCHIVOS = [
  join(FICHA, 'page.tsx'),
  ...componentes(join(FICHA, 'components')),
  // La tabla y la pestaña de grupos viven fuera de la ruta, pero solo los usa la ficha.
  join(SRC, 'components', 'TournamentTabs.tsx'),
  join(SRC, 'components', 'torneo', 'GruposDelTorneo.tsx'),
]

const BAJO_EL_PISO = /fontSize:\s*['"]?(?:[0-9]|1[0-2])(?:\.\d+)?(?:px)?['"]?[,}\s]|text-\[(?:[0-9]|1[0-2])px\]|\btext-xs\b/g

describe('ficha del torneo: nada bajo 13 px', () => {
  it('encuentra los componentes de la ficha', () => {
    expect(ARCHIVOS.length).toBeGreaterThan(15)
  })
  for (const archivo of ARCHIVOS) {
    it(relative(SRC, archivo), () => {
      expect(readFileSync(archivo, 'utf8').match(BAJO_EL_PISO) ?? []).toEqual([])
    })
  }
})
