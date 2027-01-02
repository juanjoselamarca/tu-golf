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

/**
 * Lecturas DIRECTAS del catálogo de hoyos (`from('course_holes')` o `resolverHoyosDeLaRonda(`): se saltan
 * `fetchHoyosDeLaRonda` y, con eso, la tabla de SI del match (P2 de la revisión de A1). Cada una con su motivo:
 * ninguna es la tarjeta de una ronda libre en juego. `src/scripts` (mantenimiento del catálogo) queda fuera.
 */
const LECTURA_DIRECTA_PERMITIDA: Record<string, string> = {
  'lib/data/course-holes.ts': 'la fuente única',
  'app/api/game/actions.ts': 'flujo /game (rounds), no ronda libre',
  'app/api/import/screenshot/route.ts': 'importar una tarjeta por foto: no hay ronda libre',
  'app/perfil/historial/hooks/useExpandedRounds.ts': 'historial: solo el par',
  'golf/coach/context.ts': 'coach: estadística de cancha, no un match',
  'golf/coach/detect-and-save-patterns.ts': 'coach: patrones por hoyo del historial',
  'golf/coach/tools.ts': 'coach: herramientas de consulta de cancha',
  'golf/core/course-handicap.ts': 'par de la cancha para el course handicap (no reparte golpes de un match)',
  'golf/courses/data.ts': 'catálogo de canchas',
  'lib/data/historial.ts': 'historial: solo el par',
  'lib/data/ronda-libre-nueva.ts': 'al CREAR la ronda: cuenta hoyos de la cancha (aún no hay match)',
  'lib/data/tarjeta-guardada.ts': 'tarjeta del historial (historical_rounds), no una ronda libre en juego',
  'lib/data/tournaments/leaderboard.ts': 'leaderboard del torneo (stroke play por jugador; la copa es el frente B)',
  'lib/data/tournaments/leer-para-iniciar.ts': 'validar hoyos al iniciar el torneo',
  'lib/data/tournaments/scoring.ts': 'puntaje del torneo por jugador (stroke play/stableford)',
  'lib/save-course-snapshot.ts': 'congelar el catálogo de la cancha',
  'lib/data/course-aptitud.ts': 'aptitud de la cancha al elegirla (aún no hay ronda)',
  'lib/data/carta-de-varones.ts': 'al CREAR la ronda: compara el par de las dos cartas de la cancha (aún no hay match)',
  'lib/data/skins-ronda-nueva.ts': 'Skins al CREAR la ronda (aún no hay match)',
  'lib/data/course-tees.ts': 'recálculo con el rojo de la carta hermana: solo cuenta si esa carta tiene hoyos',
  'lib/data/ficha-de-la-tarjeta.ts': 'tarjeta del historial con la ficha del género del jugador (#1055); el match sigue con la tabla de la ronda',
}
const LECTURA_DIRECTA = /from\(\s*['"]course_holes['"]\s*\)|\bresolverHoyosDeLaRonda\(/

describe('Lecturas directas de course_holes: ninguna nueva sin pasar por la fuente única', () => {
  it('nadie lee course_holes ni llama resolverHoyosDeLaRonda( fuera de los permitidos', () => {
    const intrusos = archivosFuente(SRC)
      .map(ruta => relative(SRC, ruta).split(sep).join('/'))
      .filter(rel => !rel.startsWith('scripts/') && !(rel in LECTURA_DIRECTA_PERMITIDA))
      .filter(rel => LECTURA_DIRECTA.test(readFileSync(join(SRC, rel), 'utf8')))
    expect(intrusos, 'Los hoyos de una ronda libre se leen con fetchHoyosDeLaRondaLibre (course-holes.ts)').toEqual([])
  })

  it('los permitidos siguen leyendo directo (si no, sacarlos de la lista)', () => {
    for (const rel of Object.keys(LECTURA_DIRECTA_PERMITIDA)) {
      expect(readFileSync(join(SRC, rel), 'utf8'), rel).toMatch(LECTURA_DIRECTA)
    }
  })
})
