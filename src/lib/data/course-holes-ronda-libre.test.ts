/**
 * Un solo punto de lectura de los hoyos de una RONDA LIBRE: `fetchHoyosDeLaRondaLibre`.
 *
 * En match play neto la tabla de SI será la carta del que recibe golpes (LB-22): si un consumidor
 * de la ronda libre lee `fetchHoyosDeLaRonda` directo, se salta esa tabla y reparte los golpes con
 * otra. Este escaneo falla si aparece una llamada nueva fuera del envoltorio y de los usos que NO
 * son de una ronda libre en juego (con el motivo de cada uno).
 */
import { describe, it, expect, vi } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const SRC = join(process.cwd(), 'src')

/** Archivos que pueden llamar `fetchHoyosDeLaRonda(` directo, y por qué. */
const PERMITIDOS: Record<string, string> = {
  'lib/data/course-holes.ts': 'define fetchHoyosDeLaRonda y el envoltorio',
  'lib/data/ajuste-whs-fila.ts': 'ajuste WHS de una fila del historial: SI de la cancha del jugador, no del match',
  'lib/data/import-tarjeta.ts': 'importar una tarjeta al historial: no hay ronda libre',
  'lib/data/ronda-libre-equipos.ts': 'handicap de equipo al CREAR la ronda (formatos de equipo, aún no existe la ronda)',
  'lib/data/ronda-metadata.ts': 'metadata/OG de la ronda: solo lee el par, nunca el SI',
}

function archivosFuente(dir: string): string[] {
  const out: string[] = []
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) {
      if (nombre === '__tests__' || nombre === 'node_modules') continue
      out.push(...archivosFuente(ruta))
    } else if (/\.(ts|tsx)$/.test(nombre) && !/\.test\.(ts|tsx)$/.test(nombre)) {
      out.push(ruta)
    }
  }
  return out
}

describe('fetchHoyosDeLaRondaLibre: punto único de lectura de los hoyos de una ronda libre', () => {
  it('nadie llama fetchHoyosDeLaRonda( fuera del envoltorio y de los usos permitidos', () => {
    const intrusos = archivosFuente(SRC)
      .map(ruta => relative(SRC, ruta).split(sep).join('/'))
      .filter(rel => !(rel in PERMITIDOS))
      .filter(rel => /\bfetchHoyosDeLaRonda\(/.test(readFileSync(join(SRC, rel), 'utf8')))
    expect(intrusos, 'Leer los hoyos de una ronda libre con fetchHoyosDeLaRondaLibre (course-holes.ts)').toEqual([])
  })

  it('los permitidos siguen existiendo y llamándola (si no, sacarlos de la lista)', () => {
    for (const rel of Object.keys(PERMITIDOS)) {
      expect(readFileSync(join(SRC, rel), 'utf8'), rel).toMatch(/\bfetchHoyosDeLaRonda\(/)
    }
  })

  it('sin cancha devuelve [] sin consultar (con cancha: course-holes.test.ts)', async () => {
    const { fetchHoyosDeLaRondaLibre } = await import('./course-holes')
    const from = vi.fn(() => { throw new Error('no debía consultar') })
    expect(await fetchHoyosDeLaRondaLibre({ from } as never, { id: 'r1', course_id: null, recorridos: null, formato_juego: 'match_play', modo_juego: 'neto' })).toEqual([])
    expect(from).not.toHaveBeenCalled()
  })
})
