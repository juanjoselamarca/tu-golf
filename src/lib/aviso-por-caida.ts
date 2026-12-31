/**
 * Aviso de una caída que se repite en cada poll. Cada visor relee cada 10 s: sin esto una base caída manda un aviso
 * por poll y por visor. `primeraVez` dice si hay que avisar (una vez por clave e instancia); una lectura buena la
 * `rearmar` para avisar si vuelve a caer. Fuente única del patrón (ronda en vivo, tablero en vivo del torneo).
 */
export interface AvisoPorCaida {
  /** `true` solo la primera vez desde la última lectura buena de esa clave: ahí se avisa. */
  primeraVez(clave: string): boolean
  /** Lectura buena: la clave vuelve a avisar si cae otra vez. */
  rearmar(clave: string): void
}

/** Tope de claves en memoria: una caída larga con muchas claves distintas no crece sin fin (se vacía y re-avisa). */
const MAX_CLAVES = 1000

export function avisoPorCaida(): AvisoPorCaida {
  const avisadas = new Set<string>()
  return {
    primeraVez(clave) {
      if (avisadas.has(clave)) return false
      if (avisadas.size >= MAX_CLAVES) avisadas.clear()
      avisadas.add(clave)
      return true
    },
    rearmar(clave) {
      avisadas.delete(clave)
    },
  }
}
