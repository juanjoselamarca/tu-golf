/**
 * Quién da y quién recibe golpes en un match play neto, y cuántos: para que el comité lo vea al armar los matches
 * («Da 3 golpes» / «Recibe 3 golpes», inbox Juanjo 10-dic e9ac46ab). No es una cuenta propia: la diferencia sale de
 * `calcularDiferenciaHandicap` (R&A 6.2a, 100 % de la diferencia), la misma que reparte `calcularMatchPlay`. Los HCP
 * que recibe son los de juego del match (`hcpDeJuegoDeLosInscritos`, la cadena de la tarjeta), no los índices.
 */
import { calcularDiferenciaHandicap, esHandicapUsable } from '@/golf/formats/match-play'
import { isMatchPlayFormat, resolveFormatoJuego } from '@/golf/formats'
import { modoDeJuego } from '@/golf/core/rules'

/** ¿El match reparte golpes? Match play neto (en gross nadie recibe; en stroke play no hay rival). */
export function matchConGolpes(t: { modo_juego?: string | null; formato_juego?: string | null; format?: string | null }): boolean {
  return isMatchPlayFormat(resolveFormatoJuego(t)) && modoDeJuego(t.modo_juego) === 'neto'
}

export interface VentajaDelMatch {
  /** El que recibe los golpes (el de MAYOR HCP de juego); null con HCP iguales: nadie recibe. */
  recibe: 'a' | 'b' | null
  golpes: number
}

/** La ventaja del match entre dos HCP de juego; null si alguno falta (no se inventa un número). */
export function ventajaDelMatch(hcpA: number | null | undefined, hcpB: number | null | undefined): VentajaDelMatch | null {
  if (!esHandicapUsable(hcpA) || !esHandicapUsable(hcpB)) return null
  const [a, b] = calcularDiferenciaHandicap(hcpA, hcpB)
  if (a > 0) return { recibe: 'a', golpes: a }
  if (b > 0) return { recibe: 'b', golpes: b }
  return { recibe: null, golpes: 0 }
}

/** «Recibe 3 golpes» / «Da 1 golpe» desde el lado de un jugador; null si nadie recibe o no se sabe. */
export function textoDeLaVentaja(v: VentajaDelMatch | null, lado: 'a' | 'b'): string | null {
  if (!v || v.recibe == null) return null
  const golpes = `${v.golpes} golpe${v.golpes === 1 ? '' : 's'}`
  return v.recibe === lado ? `Recibe ${golpes}` : `Da ${golpes}`
}
