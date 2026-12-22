/**
 * Los manifiestos de la carpeta de respaldos, del más viejo al más nuevo. Los leen el respaldo diario (para comparar
 * con lo que ya hay) y `restaurar.mjs` (para elegir la fecha). Uno ilegible se salta: no es motivo para no respaldar.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ES_DIA = /^\d{4}-\d{2}-\d{2}$/

/** Los días que tienen un respaldo (carpeta con `_manifiesto.json`), ordenados. */
export function diasConRespaldo(raiz) {
  if (!existsSync(raiz)) return []
  return readdirSync(raiz).filter(d => ES_DIA.test(d) && existsSync(join(raiz, d, '_manifiesto.json'))).sort()
}

/** @returns {{ dia: string, tablas?: Record<string, { filas?: number }> }[]} */
export function leerManifiestos(raiz) {
  return diasConRespaldo(raiz).flatMap(dia => {
    try {
      const m = JSON.parse(readFileSync(join(raiz, dia, '_manifiesto.json'), 'utf8'))
      return m && typeof m === 'object' ? [{ ...m, dia }] : []
    } catch { return [] }
  })
}
