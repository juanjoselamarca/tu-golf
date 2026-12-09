// ============================================================
// Normalización canónica de nombres de cancha — FUENTE ÚNICA.
//
// Usada por el matcher TS (findBestCourseMatch) y espejada en el
// RPC `resolve_and_link_course` (SQL). Objetivo: que la MISMA cancha
// escrita de formas distintas (Garmin, FedeGolf, OCR, manual) colapse
// a una sola forma, y que canchas distintas NO colapsen.
//
// Reglas:
//  - minúsculas + sin acentos
//  - quita marcadores de género (VARONES/DAMAS/CABALLEROS)
//  - separadores/puntuación (. ~ - / , etc.) → espacio
//  - dropea palabras de relleno (club, golf, de, las, country, ...)
//    → así "C.G." y "Club de Golf" colapsan a lo mismo (c/g quedan
//      como tokens de 1 char y se filtran)
//  - ordena los tokens restantes → insensible al orden del loop
//    (Norte-Este == Este-Norte)
// ============================================================

/** Palabras genéricas que no distinguen una cancha de otra. */
export const COMMON_WORDS = new Set([
  'club', 'de', 'golf', 'las', 'los', 'la', 'el', 'del', 'y',
  'country', 'campo', 'and', 'the', 'links', 'course', 'cg',
  '18', '9', 'hole', 'holes', 'hoyos',
])

const GENDER_RE = /\(?\s*\b(varones|damas|caballeros)\b\s*\)?/gi

/** Quita acentos y baja a minúsculas. */
function deburr(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/**
 * Tokens significativos de un nombre: sin género, sin puntuación,
 * sin palabras comunes, sin tokens de 1 char. NO ordenados.
 */
export function significantTokens(name: string): string[] {
  if (!name) return []
  const noGender = deburr(name).replace(GENDER_RE, ' ')
  return noGender
    .replace(/[^a-z0-9\s]/g, ' ') // puntuación/separadores → espacio
    .split(/\s+/)
    .map(w => w.trim())
    .filter(w => w.length > 1 && !COMMON_WORDS.has(w))
}

/**
 * Forma canónica ORDENADA: tokens significativos en su orden original.
 * Distingue el orden del loop (Norte-Este ≠ Este-Norte) — importa porque
 * los pares hoyo-a-hoyo difieren aunque CR/slope sean iguales. Match primario.
 */
export function canonicalOrdered(name: string): string {
  return significantTokens(name).join(' ')
}

/**
 * Forma canónica ORDENADA-ALFABÉTICA (insensible al orden): tokens
 * significativos ordenados. Sólo como FALLBACK cuando no hay match exacto
 * ordenado (ej. convención de nombre distinta entre Garmin y FedeGolf).
 * Dos nombres que refieren a la misma cancha (salvo orden) colapsan aquí.
 */
export function normalizeCourseName(name: string): string {
  return significantTokens(name).slice().sort().join(' ')
}

/**
 * Nombre de catálogo sin su marcador de género ("(VARONES)", "DAMAS", ...),
 * con espacios colapsados. A diferencia de `normalizeCourseName` NO dropea
 * palabras ni reordena: sirve para emparejar las variantes VARONES/DAMAS de la
 * misma fila FedeGolf (ver `gender-variant.ts`).
 */
export function stripGenderMarker(name: string): string {
  return name.replace(GENDER_RE, ' ').replace(/\s+/g, ' ').trim()
}

/** Marcador de género embebido en el nombre de catálogo: 'V' | 'D' | null. */
export function courseGenderMarker(name: string): 'V' | 'D' | null {
  if (!name) return null
  const m = deburr(name).match(/\b(varones|damas|caballeros)\b/)
  if (!m) return null
  return m[1] === 'damas' ? 'D' : 'V'
}

/**
 * Separador entre el club y el recorrido en los nombres de catálogo, Garmin y FedeGolf:
 * " - ", " – ", " — ", " ~ " o " / " con espacios alrededor ("C.G. Los Leones - Los Leones",
 * "C.G. Las Brisas De Santo Domingo / Norte - Este"). FUENTE ÚNICA: `clubOficial` y
 * `nombreCortoDeLaCancha` cortan con esta misma expresión.
 */
export const SEPARADOR_DE_RECORRIDO_RE = /\s+[-–—~/]\s+/

/**
 * Tipo de club al inicio del nombre ("C.G.", "C.G.P.", "C.C.", "C.N.C.", "A.A.", "Club de Golf",
 * "Club Golf", "Golf Club"). FUENTE ÚNICA para quitarlo SOLO al comparar (forma del club) y en el
 * monograma. Nunca se quita del nombre que se MUESTRA (regla de producto: nombre oficial completo).
 */
export const PREFIJO_DE_CLUB_RE = /^(?:c\.\s*g\.\s*p\.|c\.\s*n\.\s*c\.|c\.\s*g\.|c\.\s*c\.|a\.\s*a\.|club\s+(?:de\s+)?golf|golf\s+club)\s+/i

/** Tipo de club al final del nombre ("Iquique C.C.", "Valdivia G.C.", "Hacienda Chicureo C.G.", "... S.C."). */
export const SUFIJO_DE_CLUB_RE = /\s+(?:c\.\s*g\.|c\.\s*c\.|g\.\s*c\.|s\.\s*c\.|golf\s+club|country\s+club)$/i

/**
 * Forma ESTRICTA del club para reconocerlo en el catálogo: sin género, sin el tipo de club al
 * inicio o al final, minúsculas, sin acentos ni puntuación, CONSERVANDO todas las palabras
 * (artículos y tokens de 1 carácter incluidos). A diferencia de `canonicalOrdered`, que dropea
 * "los" y "7", acá "C.G. 7 Rios" ("7 rios") nunca iguala a "Los Ríos" ("los rios").
 */
export function formaDelClub(nombre: string): string {
  const sinTipo = stripGenderMarker(nombre ?? '').replace(PREFIJO_DE_CLUB_RE, '').replace(SUFIJO_DE_CLUB_RE, '')
  return deburr(sinTipo).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Nombre corto de la cancha para una cabecera angosta (el anotador de la copa a 390 px): el club, sin el recorrido
 * y sin el género. «C.G. Los Leones - Los Leones (VARONES)» → «C.G. Los Leones».
 * REGLA DE PRODUCTO (Juanjo): el nombre del club va completo, con su tipo («C.G.», «C.C.», …), nunca recortado
 * («C.G. Los Leones», jamás «Los Leones»). Si no cabe, la cabecera hace «…»; el nombre no se recorta aquí.
 */
export function nombreCortoDeLaCancha(nombre: string): string {
  const sinGenero = stripGenderMarker(nombre ?? '')
  const club = sinGenero.split(SEPARADOR_DE_RECORRIDO_RE)[0].trim()
  return club || sinGenero
}
