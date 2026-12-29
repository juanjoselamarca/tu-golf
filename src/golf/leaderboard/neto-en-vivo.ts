// src/golf/leaderboard/neto-en-vivo.ts
//
// El neto a mitad de vuelta de las copas de 9 hoyos por parejas (Padre-Hijo: scramble, hoyos 10-18) es el del motor
// (`overUnderNeto` de `calcularScramble` / `calcularFoursome`): cada golpe de la pareja se resta recién al jugar el
// hoyo donde lo recibe, según el stroke index. Ejemplo: recibe 6 y ya jugó 4 de los hoyos donde los recibe → lleva 4
// restados. Con la tarjeta terminada están los 6. Decisión de Juanjo (PM, 28-dic-2026), que reemplaza la del 8-dic
// (hándicap entero desde el primer hoyo). Tablero, scorer, vista de la ronda y push leen ese número sin ajustarlo.

import { isSharedBallFormat, netoSeAplicaAlTotal } from '@/golf/formats'

/**
 * La forma de una copa de 9 por neto: 9 hoyos, bola compartida (scramble, foursome: un hándicap por pareja) y neto al
 * total (`netoSeAplicaAlTotal`). La usa el en vivo del Padre-Hijo para reconocer su torneo.
 */
export function rondaConFormaDeCopa(r: { hoyos: number | null | undefined; formato: string | null | undefined; modo: string | null | undefined }): boolean {
  return r.hoyos === 9 && isSharedBallFormat(r.formato) && netoSeAplicaAlTotal(r.formato, r.modo)
}

/**
 * Golpes que la pareja recibió en los hoyos YA jugados, con el reparto por SI del motor (`strokesRecibidos`). Jugado =
 * con bruto: el motor (`calcularScramble`, `calcularFoursome`) deja `gross: null` en los hoyos sin score válido. El
 * bruto vs par menos esto es el neto de lo jugado: desde ahí el GWI del Padre-Hijo proyecta, en neto, lo que falta.
 */
export function golpesJugados(r: { holes: ReadonlyArray<{ strokesRecibidos: number; gross: number | null }> }): number {
  return r.holes.reduce((s, h) => s + (h.gross != null ? h.strokesRecibidos : 0), 0)
}
