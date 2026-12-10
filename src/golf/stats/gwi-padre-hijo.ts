/**
 * src/golf/stats/gwi-padre-hijo.ts
 *
 * GWI del leaderboard por neto (Padre-Hijo del LB Open: scramble neto, diseño cerrado por Juanjo el 10-dic-2026):
 * % de que cada pareja gane el torneo según su neto y los hoyos que le quedan. Modelo del mockup aprobado
 * (`.claude/lb-transiciones/gen-borrador.mjs`, `gwi`):
 *
 * - Cada hoyo que queda, relativo a par: −2 4 %, −1 36 %, 0 48 %, +1 12 % (`REPARTO_DEL_HOYO_NETO`).
 * - Gana el neto más bajo; un empate en el 1º se reparte en partes iguales entre los empatados.
 * - 0 % si ya no hay cómo ganar; si no, entre 1 % y 99 % (`porcentajeDelGwi`).
 */

import { porcentajeDelGwi } from './gwi-porcentaje'

/** Resultado de cada hoyo restante, relativo a par, y su probabilidad. */
export const REPARTO_DEL_HOYO_NETO: ReadonlyArray<readonly [number, number]> = [[-2, 0.04], [-1, 0.36], [0, 0.48], [1, 0.12]]

export interface ParejaParaGwi {
  id: string
  /** Neto acumulado relativo a par (−4 = 4 bajo par). */
  neto: number
  /** Hoyos que le quedan por jugar. */
  hoyosPorJugar: number
}

/** Distribución del neto final de una pareja. Datos raros (NaN, negativos) se acotan: nunca rompen el cálculo. */
export function netoFinal(neto: number, hoyosPorJugar: number): Map<number, number> {
  const quedan = Math.max(0, Math.trunc(Number.isFinite(hoyosPorJugar) ? hoyosPorJugar : 0))
  let d = new Map<number, number>([[Math.round(Number.isFinite(neto) ? neto : 0), 1]])
  for (let h = 0; h < quedan; h++) {
    const n = new Map<number, number>()
    for (const [v, p] of d) for (const [dv, q] of REPARTO_DEL_HOYO_NETO) n.set(v + dv, (n.get(v + dv) ?? 0) + p * q)
    d = n
  }
  return d
}

/** Probabilidad cruda (0..1) de ganar de cada pareja, por id. */
export function probabilidadesPadreHijo(parejas: readonly ParejaParaGwi[]): Record<string, number> {
  const dist = new Map(parejas.map((p) => [p.id, netoFinal(p.neto, p.hoyosPorJugar)] as const))
  const res: Record<string, number> = {}
  for (const yo of parejas) {
    let total = 0
    for (const [s, ps] of dist.get(yo.id)!) {
      // Polinomio en el número de parejas que empatan conmigo en s (todas las demás, peores o iguales).
      let poly = [1]
      for (const otra of parejas) {
        if (otra.id === yo.id) continue
        let peor = 0
        let igual = 0
        for (const [v, p] of dist.get(otra.id)!) {
          if (v > s) peor += p
          else if (v === s) igual += p
        }
        const n = new Array<number>(poly.length + 1).fill(0)
        poly.forEach((c, k) => { n[k] += c * peor; n[k + 1] += c * igual })
        poly = n
      }
      // Empate en el 1º con k más: se lleva 1/(k+1).
      total += ps * poly.reduce((a, c, k) => a + c / (k + 1), 0)
    }
    res[yo.id] = total
  }
  return res
}

/** GWI para mostrar (%) de cada pareja, por id. */
export function gwiPadreHijo(parejas: readonly ParejaParaGwi[]): Record<string, number> {
  const crudo = probabilidadesPadreHijo(parejas)
  return Object.fromEntries(Object.entries(crudo).map(([id, p]) => [id, porcentajeDelGwi(p)]))
}
