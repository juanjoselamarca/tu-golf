import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * DESIGN.md §Tipografía: piso absoluto 13 px (la app se lee al sol). El en vivo de la copa (Ryder) y del
 * match play es lo que mira el espectador en la cancha; la única excepción a la regla es el widget PGA del home.
 * QA design 11-dic-2026: la fila del match («Final», «½ y ½», «6 de 9», «×2»), la marca «C» del capitán,
 * el «Empate» de la probabilidad, la cabecera «En vivo» y el cuadro de match play iban en 11–12 px.
 */
const ARCHIVOS = [
  'FilaDelMatchDeLaCopa.tsx',
  'MarcaDeCapitan.tsx',
  'GwiCaraACara.tsx',
  'MatchPlayBracket.tsx',
  'MatchPlayHeadToHead.tsx',
  '../LiveHeader.tsx',
]

describe('en vivo de match play y copa: nada bajo 13 px', () => {
  for (const archivo of ARCHIVOS) {
    it(archivo, () => {
      const fuente = readFileSync(join(__dirname, archivo), 'utf8')
      const bajoElPiso = fuente.match(/fontSize:\s*['"]?(?:[0-9]|1[0-2])(?:\.\d+)?px['"]?/g) ?? []
      expect(bajoElPiso).toEqual([])
    })
  }
})
