/**
 * Nombre oficial del club de una ronda — FUENTE ÚNICA.
 *
 * Una misma cancha llega escrita de muchas formas ("Club de Golf Los Leones",
 * "C.G. Los Leones - Los Leones (VARONES)", "Los Leones"). La app muestra el nombre
 * OFICIAL de FedeGolf (`FEDEGOLF_CLUBES`), literal y nunca recortado.
 *
 * Regla: nunca adivinar. El club sale del id FedeGolf de la cancha si se conoce; si no,
 * de una parte del nombre (hasta un separador " - ", " / " o " ~ ") cuya forma
 * normalizada sea IGUAL a la de un club del catálogo. Sin igualdad exacta, el nombre se
 * muestra tal cual (sin marcador de género). Así "La Dehesa" nunca se confunde con
 * "Lomas De La Dehesa" ni "Cachagua" con "Costa Cachagua".
 */

import { canonicalOrdered, stripGenderMarker } from './course-name'
import { FEDEGOLF_CLUBES, type FedegolfClub } from './clubes-fedegolf'

export interface ClubOficial {
  /** Nombre a mostrar: el oficial FedeGolf si se reconoció el club; si no, el literal sin género. */
  nombre: string
  /** Recorrido dentro del club ("Norte - Este"), si el nombre lo trae y no repite el club. */
  recorrido: string | null
  /** true si el club es uno del catálogo FedeGolf. */
  esFederado: boolean
}

/** Separador entre club y recorrido en los nombres de catálogo y de Garmin. */
const SEPARADOR_RE = /\s+[-/~]\s+/g

const CLUB_POR_FORMA: ReadonlyMap<string, FedegolfClub> = new Map(
  FEDEGOLF_CLUBES.map(c => [canonicalOrdered(c.nombre), c] as const),
)

const CLUB_POR_ID: ReadonlyMap<number, FedegolfClub> = new Map(FEDEGOLF_CLUBES.map(c => [c.id, c] as const))

/** Cortes posibles del nombre en (club, resto): cada separador, y el nombre entero sin resto. */
function cortes(nombre: string): { club: string; resto: string | null }[] {
  const out: { club: string; resto: string | null }[] = []
  for (const m of nombre.matchAll(SEPARADOR_RE)) {
    const i = m.index ?? 0
    out.push({ club: nombre.slice(0, i), resto: nombre.slice(i + m[0].length) })
  }
  out.push({ club: nombre, resto: null })
  return out
}

function recorridoDe(resto: string | null, club: FedegolfClub): string | null {
  if (resto == null) return null
  const limpio = resto.trim()
  if (!limpio) return null
  // "C.G. Los Leones - Los Leones": el recorrido que repite el club no es un recorrido.
  return canonicalOrdered(limpio) === canonicalOrdered(club.nombre) ? null : limpio
}

export function clubOficial(courseName: string | null | undefined, clubIdFedegolf?: number | null): ClubOficial {
  const literal = stripGenderMarker(courseName ?? '')
  const porId = clubIdFedegolf != null ? CLUB_POR_ID.get(clubIdFedegolf) ?? null : null

  for (const { club, resto } of cortes(literal)) {
    const forma = canonicalOrdered(club)
    if (!forma) continue
    const encontrado = CLUB_POR_FORMA.get(forma)
    if (!encontrado) continue
    // Con id conocido manda el id: si el nombre apunta a OTRO club, no se mezcla el recorrido.
    if (porId && porId.id !== encontrado.id) break
    return { nombre: encontrado.nombre, recorrido: recorridoDe(resto, encontrado), esFederado: true }
  }

  if (porId) return { nombre: porId.nombre, recorrido: null, esFederado: true }
  return { nombre: literal, recorrido: null, esFederado: false }
}

/** Prefijos y sufijos de tipo de club que no van en el monograma. */
const TIPO_DE_CLUB_RE = /^(c\.g\.p\.|c\.n\.c\.|c\.g\.|c\.c\.|a\.a\.|g\.c\.|s\.c\.|club de golf|the)$/i
/** Conectores y artículos que no aportan inicial salvo al inicio ("Lomas De La Dehesa" → LD). */
const CONECTORES = new Set(['de', 'del', 'y', 'la', 'las', 'los', 'el'])

/**
 * Monograma del club: 2 iniciales del nombre sin "C.G.", "C.G.P.", "C.C.", "C.N.C.",
 * "A.A.", "G.C.", "Club de Golf" ni "The". "C.G. Los Leones" → "LL", "C.G. Las Brisas De
 * Chicureo" → "LB", "C.G. Lomas De La Dehesa" → "LD". Un nombre de una palabra da sus 2 primeras letras ("Iquique C.C." → "IQ").
 * Se reemplaza por el logo real del club cuando exista.
 */
export function monogramaDelClub(nombre: string | null | undefined): string {
  const sinGenero = stripGenderMarker(nombre ?? '').replace(/^club de golf\s+/i, '')
  const palabras = sinGenero
    .split(/\s+/)
    .filter(p => p && !TIPO_DE_CLUB_RE.test(p))
  if (palabras.length === 0) return ''
  const base = [palabras[0], ...palabras.slice(1).filter(p => !CONECTORES.has(p.toLowerCase()))]
  if (base.length === 1) return base[0].slice(0, 2).toUpperCase()
  return (base[0][0] + base[1][0]).toUpperCase()
}
