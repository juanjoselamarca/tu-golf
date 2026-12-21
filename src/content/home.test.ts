import { describe, it, expect } from 'vitest'
import { HOME } from './home'
import { featureDelModo } from '@/golf/billing/modo-por-plan'
import { KNOWN_FORMAT_KEYS } from '@/golf/formats'
// Lista canónica de voseo: `scripts/lib/voseo.mjs`. Acá vivía una segunda lista
// inline que cazaba formas que la canónica dejaba pasar (y al revés). Si falta
// una forma se agrega ALLÁ y la ganan los cuatro detectores a la vez.
import { buscarVoseo } from '../../scripts/lib/voseo.mjs'

/**
 * Guardia anti-voseo del copy del HOME.
 *
 * Regla dura (memoria `feedback_copy_sin_voseo` + `project_home_mensaje_marketing`):
 * el copy va en español de Chile (tú). El voseo está PROHIBIDO. Este test bloquea
 * en CI cualquier forma vos que se cuele (imperativo `subí/mirá/elegí` o presente
 * `tenés/querés/podés`), que es donde Claude se ha colado históricamente.
 */

/** Recolecta recursivamente todos los strings de un objeto. */
function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach(v => collectStrings(v, out))
  else if (value && typeof value === 'object') Object.values(value).forEach(v => collectStrings(v, out))
  return out
}

const ALL_STRINGS = collectStrings(HOME)
const FULL_TEXT = ALL_STRINGS.join('\n')

describe('HOME copy — anti-voseo', () => {
  it('no contiene ninguna forma de voseo', () => {
    const hits = [...new Set(buscarVoseo(FULL_TEXT))].map((forma: string) => {
      const idx = FULL_TEXT.toLowerCase().indexOf(forma.toLowerCase())
      const snippet = FULL_TEXT.slice(Math.max(0, idx - 25), idx + forma.length + 25).replace(/\n/g, ' ')
      return `"${forma}" → …${snippet}…`
    })
    expect(hits, `Voseo detectado en el copy del HOME:\n${hits.join('\n')}`).toEqual([])
  })

  it('tiene copy en todas las secciones principales', () => {
    expect(ALL_STRINGS.length).toBeGreaterThan(30)
    for (const key of ['meta', 'hero', 'pga', 'torneos', 'tuGolf'] as const) {
      expect(collectStrings(HOME[key]).length, `sección "${key}" sin copy`).toBeGreaterThan(0)
    }
  })
})

/**
 * El home solo promete lo que un usuario recién registrado puede usar hoy (9-dic-2026).
 * El home anterior ofrecía una prueba gratis del coach que no existía, "el diagnóstico del
 * coach en cada ronda" en el plan gratis (el coach es beta cerrada) y "cancela cuando
 * quieras" sin que hubiera nada que pagar. Si alguna de estas vuelve, tiene que existir antes.
 */
describe('HOME copy — sin promesas que la app no cumple', () => {
  const PROHIBIDAS: Array<[RegExp, string]> = [
    [/prueba gratis|primeras rondas|trial/i, 'prueba gratis (no existe)'],
    [/cancela cuando quieras/i, 'no hay suscripción que cancelar'],
    [/coach|taiger/i, 'el coach es beta cerrada: no se vende en el home'],
    [/\bpro\b(?! del tour)|premium/i, 'el plan Pro no se puede comprar todavía ("los pro del tour" son los jugadores)'],
    [/sincroniza/i, 'la importación no sincroniza: es pantallazo o archivo'],
    [/federaci[oó]n|fedegolf|grint|18birdies|arccos|hole19/i, 'sin marcas con riesgo legal'],
    [/ranking|tablero/i, 'se dice leaderboard (Juanjo, 9-dic)'],
    [/en beta/i, 'el coach es beta CERRADA: "en beta" se lee como que se puede probar'],
  ]
  for (const [re, motivo] of PROHIBIDAS) {
    it(`no promete: ${motivo}`, () => {
      expect(ALL_STRINGS.filter((s) => re.test(s))).toEqual([])
    })
  }
})

/**
 * El paywall está encendido en prod: lo que el home promete tiene que ser gratis.
 * "Con hándicap incluido" se apoya en el Stroke Play neto. Si se vuelve Pro, este
 * test obliga a cambiar el copy en el mismo PR. Usa la regla canónica del paywall.
 */
describe('HOME copy — alineado con el paywall', () => {
  it('el copy promete hándicap/neto', () => {
    expect(ALL_STRINGS.some((s) => /neto|hándicap/i.test(s))).toBe(true)
  })
  it('el Stroke Play, en gross y en neto, no pide plan', () => {
    expect(KNOWN_FORMAT_KEYS).toContain('stroke_play') // si se renombra, el test no queda en vacío
    expect(featureDelModo('stroke_play', 'neto')).toBeNull()
    expect(featureDelModo('stroke_play', 'gross')).toBeNull()
  })
  it('la copa por equipos (match play) en gross no pide plan', () => {
    expect(KNOWN_FORMAT_KEYS).toContain('match_play')
    expect(featureDelModo('match_play', 'gross')).toBeNull()
  })
  it('control: la regla sí detecta un neto Pro (el test discrimina)', () => {
    expect(featureDelModo('stableford', 'neto')).not.toBeNull()
  })
})

describe('HOME copy — Garmin solo en la importación', () => {
  it('la única mención de Garmin es el ítem de importación', () => {
    expect(ALL_STRINGS.filter((s) => /garmin/i.test(s))).toEqual([HOME.tuGolf.items[2].title])
  })
})

/**
 * Lo que existe pero no está abierto a todos va con su etiqueta (9-dic): los juegos del grupo (Timba libre y
 * Skins: hoy solo admins y probadores, el resto ve "Próximamente") y el análisis con IA (coach en beta cerrada).
 * Si se nombran fuera de su bloque etiquetado, el home promete de más.
 */
describe('HOME copy — lo que aún no está abierto lleva etiqueta', () => {
  it('los dos bloques tienen su etiqueta', () => {
    expect(HOME.torneos.juegos.pronto.trim()).not.toBe('')
    expect(HOME.tuGolf.ia.pronto.trim()).not.toBe('')
  })
  const fuera = (bloque: object) => ALL_STRINGS.filter((s) => !collectStrings(bloque).includes(s))
  it('Colombiana, 2-0-2 y Skins solo en los juegos del grupo', () => {
    expect(fuera(HOME.torneos.juegos).filter((s) => /colombiana|2-0-2|skins|timba/i.test(s))).toEqual([])
  })
  it('la IA solo en su bloque', () => {
    expect(fuera(HOME.tuGolf.ia).filter((s) => /\bIA\b|inteligencia artificial/.test(s))).toEqual([])
  })
})

/** La Ryder Cup es marca de terceros: solo en la franja del tour (con descargo) y como comparación en la copa. */
describe('HOME copy — la Ryder Cup, solo como guiño', () => {
  it('la franja del tour lleva el descargo de no afiliación', () => {
    expect(HOME.tour.aviso).toMatch(/no está afiliado/)
  })
  it('aparece solo en la frase aprobada', () => {
    const permitidas = [HOME.torneos.campeonatos.desc, ...collectStrings(HOME.tour)]
    expect(ALL_STRINGS.filter((s) => /ryder/i.test(s) && !permitidas.includes(s))).toEqual([])
    expect(HOME.torneos.campeonatos.desc.startsWith('Al estilo de la Ryder Cup')).toBe(true)
  })
})
