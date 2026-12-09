/**
 * Inferencia de hole count para rondas históricas.
 *
 * `historical_rounds.holes_played` es null en ~68% de las rondas (datos viejos
 * sin la columna populated). Para no contaminar agregados (avg score, promedio
 * por cancha, tendencias) con la mezcla de 9h/18h, este helper infiere el
 * hole count desde el campo `scores` cuando `holes_played` está ausente.
 *
 * Returns:
 *   9 | 18 si se puede determinar con confianza
 *   null si no hay data suficiente (scores no es array reconocible)
 *
 * NUNCA promediar entre buckets — ese es el bug que este módulo previene.
 */
export type HoleCount = 9 | 18

export type HoleCountInput = {
  holes_played?: number | null
  scores?: number[] | Record<string, number> | null
}

export function inferHoles(r: HoleCountInput): HoleCount | null {
  if (r.holes_played === 9 || r.holes_played === 18) return r.holes_played
  if (Array.isArray(r.scores)) {
    if (r.scores.length === 9) return 9
    if (r.scores.length === 18) return 18
    return null
  }
  if (r.scores && typeof r.scores === 'object') {
    const n = Object.keys(r.scores).length
    if (n === 9) return 9
    if (n === 18) return 18
  }
  return null
}

/**
 * Input shape de `historical_rounds.par_per_hole` y `rondas_libres` pares.
 *
 * La columna se guarda como JSONB objeto `{"1":4,"2":3,...}` en BD pero el
 * codebase histórico la declaraba como `number[]`. El cast forzado funcionaba
 * sólo cuando el JSONB venía deserializado por el cliente Supabase como array
 * (que no pasa con objetos). Resultado: en par 71 reales (Los Leones, Sport
 * Francés, Prince of Wales) las métricas computadas con par caían a fallback
 * par 72 sin ningún error visible.
 *
 * Este helper normaliza ambos shapes a array ordenado por número de hoyo
 * (1..N). Cualquier código que necesite consumir `par_per_hole` debe usar
 * este helper — NO castear directo a `number[]`.
 */
export type ParPerHoleInput = number[] | Record<string, number> | null | undefined

/** Rango de par de un hoyo en golf real. Fuente única (validador del historial y del import). */
export const PAR_MINIMO = 3
export const PAR_MAXIMO = 6

/** ¿Es un par de hoyo válido (entero 3..6)? */
export function esParDeHoyo(p: unknown): p is number {
  return typeof p === 'number' && Number.isInteger(p) && p >= PAR_MINIMO && p <= PAR_MAXIMO
}

/**
 * ¿Las filas del catálogo traen cada número de hoyo una sola vez? Un catálogo con números
 * repetidos (recorridos sin etiquetar, damas/varones mezclados) no dice cuál es el par de
 * ese hoyo: no se lee ni se adivina.
 */
export function tieneNumerosDeHoyoUnicos(filas: ReadonlyArray<{ numero: number }>): boolean {
  return new Set(filas.map(f => f.numero)).size === filas.length
}

/** Número de hoyo de una clave de `par_per_hole` ("1".."N"): entero ≥ 1, o null si la clave no es un hoyo. */
export function numeroDeHoyoDeLaClave(clave: string): number | null {
  const n = Number(clave)
  return Number.isInteger(n) && n >= 1 ? n : null
}

/**
 * ¿El par es una tarjeta COMPLETA desde el hoyo 1? Claves exactamente 1..K contiguas
 * (K = 9 o 18), K ≥ `posiciones` y todos los valores `esParDeHoyo`. Es la única forma de
 * par que puede poblar el catálogo compartido (`course_holes`, `par_total`): uno parcial,
 * con huecos o con claves de más (un "19") lo dejaría incompleto o corrido para todos.
 */
export function esParCompletoDesdeElUno(parPerHole: unknown, posiciones: number): boolean {
  if (parPerHole == null || typeof parPerHole !== 'object' || Array.isArray(parPerHole)) return false
  const entradas = Object.entries(parPerHole as Record<string, unknown>)
  const k = entradas.length
  if ((k !== 9 && k !== 18) || k < posiciones) return false
  const numeros = new Set<number>()
  for (const [clave, par] of entradas) {
    const n = numeroDeHoyoDeLaClave(clave)
    if (n == null || n > k || !esParDeHoyo(par)) return false
    numeros.add(n)
  }
  return numeros.size === k
}

/**
 * Par por hoyo que trae un import (foto, Garmin, CSV), sin los hoyos cuyo par no es válido.
 * Un par mal leído (un 2 de la foto) pierde SOLO ese hoyo, que después rellena el catálogo;
 * nunca tumba la ronda ni el lote. Claves: números de hoyo enteros ≥ 1. null si no queda nada.
 */
export function paresValidosDelImport(input: unknown): Record<string, number> | null {
  if (input == null || typeof input !== 'object' || Array.isArray(input)) return null
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const n = numeroDeHoyoDeLaClave(k)
    if (n != null && esParDeHoyo(v)) out[String(n)] = v
  }
  return Object.keys(out).length > 0 ? out : null
}

/**
 * Normaliza `par_per_hole` a `number[]` ordenado por hoyo.
 *
 * Acepta:
 *  - `number[]` legacy (length 9 o 18, valores en rango par válido)
 *  - `Record<string, number>` JSONB BD (keys "1".."N", values 3-6)
 *  - `null` / `undefined` / shape inválido → devuelve `null`
 *
 * Validaciones:
 *  - Length debe ser 9 o 18 (no aceptamos 12, 15, etc.)
 *  - Cada par en rango 3..6 (golf real)
 *  - Keys consecutivas desde 1 (no aceptamos huecos)
 *
 * @example
 *   parPerHoleArray({"1":4,"2":3,"3":4,...,"18":5})  // → [4,3,4,...,5]
 *   parPerHoleArray([4,3,4,5,4,4,3,4,5])             // → [4,3,4,5,4,4,3,4,5]
 *   parPerHoleArray(null)                            // → null
 *   parPerHoleArray({"1":4,"3":4})                   // → null (huecos)
 */
export function parPerHoleArray(input: ParPerHoleInput): number[] | null {
  if (input == null) return null

  // Caso 1: array legacy
  if (Array.isArray(input)) {
    if (input.length !== 9 && input.length !== 18) return null
    if (!input.every(esParDeHoyo)) return null
    return input
  }

  // Caso 2: JSONB object {"1":4, "2":3, ...}
  if (typeof input === 'object') {
    const entries = Object.entries(input)
    const len = entries.length
    if (len !== 9 && len !== 18) return null

    // Parsear keys numéricas, validar que sean consecutivas desde 1
    const sorted: Array<[number, unknown]> = []
    for (const [k, v] of entries) {
      const n = parseInt(k, 10)
      if (isNaN(n) || n < 1 || n > 18) return null
      sorted.push([n, v])
    }
    sorted.sort((a, b) => a[0] - b[0])

    // Verificar consecutividad
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i][0] !== i + 1) return null
    }

    // Extraer valores y validar par range
    const out: number[] = []
    for (const [, v] of sorted) {
      if (!esParDeHoyo(v)) return null
      out.push(v)
    }
    return out
  }

  return null
}
