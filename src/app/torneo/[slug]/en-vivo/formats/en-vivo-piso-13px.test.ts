import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * DESIGN.md §Tipografía: piso absoluto 13 px (la app se lee al sol). El en vivo de la copa (Ryder) y del
 * match play es lo que mira el espectador en la cancha; la única excepción a la regla es el widget PGA del home.
 * QA design 11-dic-2026: la fila del match («Final», «½ y ½», «6 de 9», «×2»), la marca «C» del capitán,
 * el «Empate» de la probabilidad, la cabecera «En vivo» y el cuadro de match play iban en 11–12 px; el rescate
 * (22-dic) sumó la flecha del GWI, la cabecera de la tabla de equipos y la etiqueta de los filtros.
 */
/** Todo el en vivo (`en-vivo/` y sus formatos), no una lista: un archivo nuevo queda cubierto solo. Sin tests. */
function archivosDelEnVivo(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(dir, e.name)
    if (e.isDirectory()) return archivosDelEnVivo(ruta)
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [ruta] : []
  })
}

const RAIZ = join(__dirname, '..')

describe('en vivo del torneo: nada bajo 13 px', () => {
  const archivos = archivosDelEnVivo(RAIZ)
  it('encuentra los archivos del en vivo', () => {
    expect(archivos.length).toBeGreaterThan(20)
  })
  for (const archivo of archivos) {
    it(relative(RAIZ, archivo), () => {
      const fuente = readFileSync(archivo, 'utf8')
      const bajoElPiso = fuente.match(/fontSize:\s*['"]?(?:[0-9]|1[0-2])(?:\.\d+)?(?:px)?['"]?[,}\s]/g) ?? []
      expect(bajoElPiso).toEqual([])
    })
  }
})
