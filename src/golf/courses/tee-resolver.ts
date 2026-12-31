/**
 * Resolución de CR/slope desde el catálogo oficial (`course_tees`).
 *
 * Raíz del índice corrupto: el import tomaba CR/slope del ARCHIVO importado
 * (Garmin/foto), no del tee real del catálogo. Acá se resuelve el rating contra
 * `course_tees` por color de tee + género del jugador + hoyos jugados.
 *
 * Columnas reales de `course_tees` (verificadas contra prod 2026-06-06):
 *   nombre   → color del tee (lowercase: "blanco", "azul", ...). Multi-loop:
 *              "azul_andes pro_pacifico sur" (el color es el 1er token).
 *   genero   → 'M' | 'F' (DAMAS/VARONES comparten recorrido, distinto rating).
 *   rating / slope                → CR/slope de 18 hoyos.
 *   front_course_rating / front_slope_rating → 9h front (preferido para 9h).
 *   back_course_rating  / back_slope_rating  → 9h back (una tarjeta del 10 al 18; derivación del front).
 *
 * Devuelve `null` cuando no hay match confiable: el caller NO debe inventar
 * CR/slope (ver spec import-hardening, Pieza 2).
 */

import { sinRojoDeVarones, teeNoExisteParaElGenero } from './tee-solo-damas'
import { normalizeGender } from './gender-variant'
import type { MitadDeLaCancha } from '@/golf/core/hoyos-jugados'
import { ratingsPublicadosDe9 } from '@/golf/core/ratings-de-9'

/** PostgREST puede entregar un `numeric` como texto. */
const numeroONull = (v: number | string | null | undefined): number | null => (v == null ? null : Number(v))

export interface TeeRow {
  nombre: string
  genero?: string | null
  rating: number | null
  slope: number | null
  front_course_rating?: number | null
  front_slope_rating?: number | null
  back_course_rating?: number | null
  back_slope_rating?: number | null
}

export interface ResolvedRatings {
  /** CR de 18 hoyos. */
  cr: number
  /** Slope de 18 hoyos. */
  slope: number
  /**
   * Ratings reales de 9 hoyos para alimentar `calcularDiferencial` (que espera
   * `{ cr9h, slope9h }`). `null` si el catálogo no tiene 9h → la canónica cae a
   * su fallback documentado (cr/2, slope 18h).
   */
  nineHoleRatings: { cr9h: number; slope9h: number } | null
}

function norm(s: string): string {
  // ̀-ͯ = marcas diacríticas combinantes (acentos) tras NFD.
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
}

/** Sinónimos EN→ES de colores de tee frecuentes (Garmin a veces los trae en inglés). */
const COLOR_SYNONYMS: Record<string, string> = {
  blue: 'azul', white: 'blanco', red: 'rojo', black: 'negro', gold: 'dorado',
  yellow: 'amarillo', green: 'verde', silver: 'plata', orange: 'naranjo',
  pink: 'rosado', purple: 'morado', brown: 'cafe', gray: 'gris', grey: 'gris',
  // Plurales de colores que terminan en consonante (el stem genérico no los
  // normaliza bien): se mapean a su singular.
  azules: 'azul', grises: 'gris',
}

/**
 * Reduce un color de tee a una raíz comparable: primer token (multi-loop combina
 * recorridos), sinónimo EN→ES, y sin sufijo de género/número español. Así
 * "negro"/"negras", "blue"/"azul", "blanco"/"blanca" matchean entre sí, sin
 * colapsar colores distintos (azul ≠ negras).
 */
export function canonicalColor(raw: string): string {
  // Primer token: corta loops multi-recorrido ("azul_andes pro_...") y sufijos
  // de género que algunos catálogos meten en el nombre ("amarillo - damas").
  let c = norm(raw).split(/_| - /)[0].trim()
  if (!c) return ''
  c = COLOR_SYNONYMS[c] ?? c
  // Quita plural y género solo si la raíz queda con ≥3 chars (negras→negr,
  // rojo→roj). No toca colores sin sufijo (azul, verde, gris).
  const stripped = c.replace(/s$/, '').replace(/[ao]$/, '')
  return stripped.length >= 3 ? stripped : c
}

/** Colores de tee reconocidos (forma ES base), por su raíz canónica. */
const KNOWN_COLOR_STEMS = new Set(
  ['azul', 'blanco', 'negro', 'rojo', 'dorado', 'amarillo', 'verde', 'gris',
   'plata', 'naranjo', 'celeste', 'morado', 'rosado', 'cafe', 'oro', 'marfil']
    .map(canonicalColor),
)

/**
 * Extrae el color de tee de un texto libre — típicamente el campo "tees" que el
 * OCR lee de una tarjeta Garmin ("Blue", "Men's Blue Tees", "Rojo - Damas").
 * Devuelve el color (mapeado a ES cuando viene en inglés) listo para resolver,
 * o `null` si no reconoce ningún color. No inventa: si no hay color, null.
 */
export function extractTeeColor(raw: string | null | undefined): string | null {
  if (!raw) return null
  for (const token of norm(raw).split(/[^a-z0-9]+/)) {
    if (!token) continue
    const mapped = COLOR_SYNONYMS[token] ?? token
    if (KNOWN_COLOR_STEMS.has(canonicalColor(mapped))) return mapped
  }
  return null
}

/**
 * FUENTE ÚNICA (#1236): ¿estos tees de un color tienen rating solo para el OTRO género que el del jugador? Exige
 * género conocido y que TODAS las filas digan uno reconocible (`normalizeGender`, por token exacto: 'Damas' es F,
 * 'mixto' no es nada): una fila sin género, o con uno que no se reconoce, puede ser la del jugador. Con
 * esto el color no tiene rating propio: `resolveRatings` da null y `resolverRatingsDeLaFicha` busca en la carta
 * hermana (DAMAS de una VARONES y viceversa).
 */
export function colorSoloDelOtroGenero(teesDelColor: readonly Pick<TeeRow, 'genero'>[], genero: string | null | undefined): boolean {
  const g = normalizeGender(genero)
  if (!g) return false
  return teesDelColor.length > 0 && teesDelColor.every(t => { const tg = normalizeGender(t.genero); return tg != null && tg !== g })
}

/** Los tees de una ficha que son de este color (raíz canónica), sin la fila rojo/M que no es un tee. */
export function teesDelColor<T extends TeeRow>(tees: readonly T[], teeColor: string): T[] {
  const target = canonicalColor(teeColor)
  return sinRojoDeVarones(tees).filter(t => canonicalColor(t.nombre ?? '') === target)
}

/**
 * Resuelve CR/slope para un color de tee. Devuelve `null` si no hay match
 * confiable (color desconocido o tee sin rating de 18h).
 *
 * @param genero opcional ('M'|'F'/'masculino'/'femenino'…): cuando hay tees del
 *   mismo color para ambos géneros, elige el del jugador; si el color solo tiene
 *   rating del otro género, null (`colorSoloDelOtroGenero`).
 * @param mitad en 9 hoyos, qué mitad se jugó (`mitadDeLaTarjeta`): del 10 al 18 mide con `back_*` (#1274). Sin saberlo,
 *   la ida. Con 18 hoyos no cambia nada.
 */
export function resolveRatings(
  tees: TeeRow[],
  teeColor: string | null | undefined,
  holesPlayed: number | null | undefined,
  genero?: string | null,
  mitad: MitadDeLaCancha = 'front',
): ResolvedRatings | null {
  if (!teeColor || !Array.isArray(tees) || tees.length === 0) return null
  // Rojo para un varón no existe (decisión de producto 18-dic, `tee-solo-damas.ts`): sin rating, no se cae al de damas.
  if (teeNoExisteParaElGenero(teeColor, genero)) return null

  // Las filas rojo/M (rating de damas copiado por FedeGolf en la ficha VARONES) no son un tee.
  let candidates = teesDelColor(tees, teeColor)
  if (candidates.length === 0) return null

  // Desambiguar por género si se conoce y hay tees de ambos.
  if (genero) {
    const g = normalizeGender(genero)
    const byGender = g ? candidates.filter(t => normalizeGender(t.genero) === g) : []
    if (byGender.length > 0) candidates = byGender
    // El color solo tiene rating del OTRO género (#1236, decisión de Juanjo 25-dic): sin rating propio no hay
    // diferencial (WHS: el score vale con un rating del género del jugador). `resolverRatingsDeLaFicha` lo busca
    // antes en la carta hermana.
    else if (colorSoloDelOtroGenero(candidates, genero)) return null
  }

  // Tras desambiguar por género (si se conocía), si AÚN quedan varios tees del
  // mismo color con CR/slope DISTINTOS, es ambiguo y NO se adivina → null:
  //  - sin género: el típico M vs F ('rojo - damas' / 'rojo - caballeros').
  //  - con género: loops distintos de una cancha multi-recorrido (27/36 hoyos)
  //    del MISMO género ('azul norte-sur' vs 'azul norte-este') — no sabemos
  //    qué recorrido jugó.
  // Honestidad sobre cobertura: elegir uno al azar daría un CR/slope mal → índice
  // mal. Devolver null (la ronda no aporta diferencial) es lo correcto (CERO FALLOS).
  if (candidates.length > 1) {
    const first = candidates[0]
    const ambiguo = candidates.some(
      t => Number(t.rating) !== Number(first.rating) || Number(t.slope) !== Number(first.slope),
    )
    if (ambiguo) return null
  }

  const tee = candidates[0]
  if (!tee || tee.rating == null || tee.slope == null) return null

  const cr = Number(tee.rating)
  const slope = Number(tee.slope)

  let nineHoleRatings: ResolvedRatings['nineHoleRatings'] = null
  const is9h = holesPlayed != null && holesPlayed <= 9
  if (is9h) {
    // El publicado de la mitad que se jugó, con la misma regla del motor en vivo. La vuelta sin el suyo queda en null
    // (CR/2 documentado): nunca mide con el de la ida.
    const publicado = ratingsPublicadosDe9({
      slope: Number(tee.slope),
      front_course_rating: numeroONull(tee.front_course_rating), front_slope_rating: numeroONull(tee.front_slope_rating),
      back_course_rating: numeroONull(tee.back_course_rating), back_slope_rating: numeroONull(tee.back_slope_rating),
    }, mitad)
    if (publicado) {
      nineHoleRatings = publicado
    } else if (mitad === 'front' && tee.back_course_rating != null && tee.back_slope_rating != null) {
      // Sin front explícito: aproximación documentada. El CR se deriva (18h − back),
      // pero el slope es el del BACK (no hay slope front). Mezcla deliberada y
      // acotada; suficiente para el diferencial 9h cuando no hay front rating.
      nineHoleRatings = {
        cr9h: Number((cr - Number(tee.back_course_rating)).toFixed(1)),
        slope9h: Number(tee.back_slope_rating),
      }
    }
    // Si no hay ni front ni back → null: la canónica usa cr/2 documentado.
  }

  return { cr, slope, nineHoleRatings }
}
