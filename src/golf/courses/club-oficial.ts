/**
 * Nombre oficial del club de una ronda — FUENTE ÚNICA.
 *
 * Una misma cancha llega escrita de muchas formas ("Club de Golf Los Leones",
 * "C.G. Los Leones - Los Leones (VARONES)", "Los Leones"). La app muestra el nombre
 * OFICIAL de FedeGolf (`FEDEGOLF_CLUBES`), literal y nunca recortado.
 *
 * Regla: nunca adivinar. Si la cancha se sabe NO federada, se muestra el literal. Si no, el
 * club sale del id FedeGolf de la cancha si se conoce; si no, de una parte del nombre (hasta
 * un separador `SEPARADOR_DE_RECORRIDO_RE`) cuya forma ESTRICTA (`formaDelClub`: conserva
 * artículos y números) sea IGUAL a la de un club del catálogo. Sin igualdad exacta, el nombre
 * se muestra tal cual (sin marcador de género). Así "La Dehesa" nunca se confunde con
 * "Lomas De La Dehesa", "Cachagua" con "Costa Cachagua" ni "Los Ríos" con "C.G. 7 Rios".
 */

import {
  formaDelClub, PREFIJO_DE_CLUB_RE, SEPARADOR_DE_RECORRIDO_RE, stripGenderMarker, SUFIJO_DE_CLUB_RE,
} from './course-name'
import { FEDEGOLF_CLUBES, type FedegolfClub } from './clubes-fedegolf'

export interface ClubOficial {
  /** Nombre a mostrar: el oficial FedeGolf si se reconoció el club; si no, el literal sin género. */
  nombre: string
  /** Recorrido dentro del club ("Norte - Este"), si el nombre lo trae y no repite el club. */
  recorrido: string | null
  /** true si el club es uno del catálogo FedeGolf. */
  esFederado: boolean
}

/** Opciones de `clubOficial`: lo que la cancha ya sabe de sí misma. */
export interface OpcionesClubOficial {
  /** Id FedeGolf del club de la cancha, si se conoce: manda sobre el nombre. */
  clubIdFedegolf?: number | null
  /** La cancha es conocida y NO es federada (canchas del extranjero, privadas): nunca se busca en el catálogo. */
  noFederada?: boolean
}

const SEPARADOR_GLOBAL_RE = new RegExp(SEPARADOR_DE_RECORRIDO_RE.source, 'g')

const CLUB_POR_FORMA: ReadonlyMap<string, FedegolfClub> = new Map(
  FEDEGOLF_CLUBES.map(c => [formaDelClub(c.nombre), c] as const),
)

const CLUB_POR_ID: ReadonlyMap<number, FedegolfClub> = new Map(FEDEGOLF_CLUBES.map(c => [c.id, c] as const))

/** Cortes posibles del nombre en (club, resto): cada separador, y el nombre entero sin resto. */
function cortes(nombre: string): { club: string; resto: string | null }[] {
  const out: { club: string; resto: string | null }[] = []
  for (const m of nombre.matchAll(SEPARADOR_GLOBAL_RE)) {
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
  return formaDelClub(limpio) === formaDelClub(club.nombre) ? null : limpio
}

export function clubOficial(courseName: string | null | undefined, opciones: OpcionesClubOficial = {}): ClubOficial {
  const literal = stripGenderMarker(courseName ?? '')
  if (opciones.noFederada) return { nombre: literal, recorrido: null, esFederado: false }
  const { clubIdFedegolf } = opciones
  const porId = clubIdFedegolf != null ? CLUB_POR_ID.get(clubIdFedegolf) ?? null : null

  for (const { club, resto } of cortes(literal)) {
    const forma = formaDelClub(club)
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

/** «Club (recorrido)»: cómo se nombra una cancha con su recorrido en todo texto que lee un jugador. */
export function nombreConRecorrido(club: string, recorrido: string | null): string {
  return recorrido ? `${club} (${recorrido})` : club
}

/**
 * La cancha con el nombre oficial FedeGolf y, entre paréntesis, el recorrido si no repite el club, sin el género:
 * «C.G. Los Leones - Los Leones (VARONES)» → «C.G. Los Leones»; «Club de Golf La Dehesa - Norte» → «C.G. La Dehesa
 * (Norte)». Para la ficha del torneo y /unirse, donde hay espacio para el recorrido (si no, `clubSinRecorrido`).
 */
export function canchaOficial(courseName: string | null | undefined, opciones: OpcionesClubOficial = {}): string {
  const { nombre, recorrido } = clubOficial(courseName, opciones)
  return nombreConRecorrido(nombre, recorrido)
}

/**
 * `canchaOficial` desde la fila `courses` de un torneo (`nombre` + `fedegolf_club_id`), o `null` sin cancha. La usan la
 * ficha, la vista previa del link y el en vivo: el mismo nombre en las tres.
 */
export function canchaDeLaFila(
  courses: { nombre: string | null; fedegolf_club_id?: number | null } | null | undefined,
): string | null {
  return courses?.nombre ? canchaOficial(courses.nombre, { clubIdFedegolf: courses.fedegolf_club_id }) : null
}

/** La ficha de la cancha de una ronda (`courses`), embebida en la lectura. */
export interface FichaDeLaRonda {
  nombre: string | null
  fedegolf_club_id: number | null
}

/** «C.G. Las Brisas De Santo Domingo» + «Sur - Norte»; `recorrido` null si el club tiene uno solo. */
export interface CanchaDeLaRonda {
  club: string
  recorrido: string | null
}

/**
 * La cancha de una ronda guardada, con el nombre de su ficha si la tiene (`clubOficial` con el id FedeGolf). Una ficha
 * que no es de un club federado cede al `course_name` guardado, que es lo que el jugador escribió.
 */
export function canchaDeLaRonda(courseName: string, ficha: FichaDeLaRonda | null): CanchaDeLaRonda {
  const deLaFicha = ficha?.nombre ? clubOficial(ficha.nombre, { clubIdFedegolf: ficha.fedegolf_club_id }) : null
  const club = deLaFicha?.esFederado ? deLaFicha : clubOficial(courseName)
  return { club: club.nombre, recorrido: club.recorrido }
}

/** `canchaDeLaRonda` en una línea, para lo que sale de la app (imagen, mensaje, vista previa del link). */
export function nombreDeLaCanchaDeLaRonda(courseName: string | null | undefined, ficha: FichaDeLaRonda | null): string {
  const { club, recorrido } = canchaDeLaRonda(courseName ?? '', ficha)
  return nombreConRecorrido(club, recorrido)
}

/**
 * El club de la cancha sin el recorrido, para una cabecera angosta (el anotador de ronda libre
 * a 390 px). REGLA DE PRODUCTO (Juanjo): el nombre oficial FedeGolf, completo y nunca recortado
 * ("Club de Golf La Dehesa — Norte" → "C.G. La Dehesa"; jamás "La Dehesa"). Si el club no se
 * reconoce, el literal sin género hasta el primer `SEPARADOR_DE_RECORRIDO_RE`. Si no cabe, la
 * cabecera hace «…»; el nombre no se recorta aquí.
 */
export function clubSinRecorrido(courseName: string | null | undefined, opciones: OpcionesClubOficial = {}): string {
  const club = clubOficial(courseName, opciones)
  if (club.esFederado) return club.nombre
  return club.nombre.split(SEPARADOR_DE_RECORRIDO_RE)[0].trim() || club.nombre
}

/**
 * Palabra suelta de tipo de club que no va en el monograma aunque quede en medio del nombre
 * crudo ("Club Golf …", "… Golf Course", "Marbella Country Club"). El tipo de club al inicio o
 * al final ya lo quitan `PREFIJO_DE_CLUB_RE` / `SUFIJO_DE_CLUB_RE`.
 */
const PALABRA_DE_TIPO_DE_CLUB_RE = /^(c\.g\.p\.|c\.n\.c\.|c\.g\.|c\.c\.|a\.a\.|g\.c\.|s\.c\.|club|golf|country|course|the)$/i
/** Conectores y artículos que no aportan inicial salvo al inicio ("Lomas De La Dehesa" → LD). */
const CONECTORES = new Set(['de', 'del', 'y', 'la', 'las', 'los', 'el', 'of', 'and'])
/** Preposiciones y conjunciones que una palabra de tipo de club arrastra ("Club De Polo"); los artículos no ("Club La Serena"). */
const UNIONES_DEL_TIPO = new Set(['de', 'del', 'y', 'of', 'and'])

/**
 * Monograma del club: 2 iniciales del nombre sin "C.G.", "C.G.P.", "C.C.", "C.N.C.",
 * "A.A.", "G.C.", "Club de Golf" ni las palabras sueltas club / golf / country / course / the.
 * "C.G. Los Leones" → "LL", "C.G. Las Brisas De Chicureo" → "LB", "C.G. Lomas De La Dehesa" → "LD".
 * Un nombre de una palabra da sus 2 primeras letras ("Iquique C.C." → "IQ").
 * Choques conocidos (9 grupos, p. ej. "C.G. La Dehesa" y "C.G. Lomas De La Dehesa" → "LD"): la
 * lista vive como test en club-oficial.test.ts; resolverlos es decisión de producto pendiente. Se reemplaza por el logo real del club cuando exista.
 */
export function monogramaDelClub(nombre: string | null | undefined): string {
  const sinTipo = stripGenderMarker(nombre ?? '').replace(PREFIJO_DE_CLUB_RE, '').replace(SUFIJO_DE_CLUB_RE, '')
  // Una palabra de tipo de club se lleva las preposiciones y conjunciones que la siguen ("Club
  // De Polo y Equitacion S.C." → "Polo y Equitacion" → PE), nunca un artículo: el artículo abre
  // el nombre propio ("Club La Serena" → LS, "C.G. Los Leones" → LL).
  const palabras: string[] = []
  let trasTipo = false
  for (const p of sinTipo.split(/\s+/)) {
    if (!p) continue
    if (PALABRA_DE_TIPO_DE_CLUB_RE.test(p)) { trasTipo = true; continue }
    if (trasTipo && UNIONES_DEL_TIPO.has(p.toLowerCase())) continue
    trasTipo = false
    palabras.push(p)
  }
  // Nombre hecho solo de palabras de tipo ("Club de Golf" a secas): sus iniciales (CG), no vacío.
  if (palabras.length === 0) {
    const crudas = sinTipo.split(/\s+/).filter(p => p && !CONECTORES.has(p.toLowerCase()))
    if (crudas.length === 0) return ''
    palabras.push(...crudas)
  }
  const base = [palabras[0], ...palabras.slice(1).filter(p => !CONECTORES.has(p.toLowerCase()))]
  if (base.length === 1) return base[0].slice(0, 2).toUpperCase()
  return (base[0][0] + base[1][0]).toUpperCase()
}
