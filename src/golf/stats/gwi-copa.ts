/**
 * src/golf/stats/gwi-copa.ts
 *
 * GWI de una copa por equipos estilo Ryder (LB Open, diseño cerrado por Juanjo el 10-dic-2026): % de que cada lado
 * gane la copa. Modelo del mockup aprobado (`.claude/lb-transiciones/gen-borrador.mjs`, `dist` y `estado`):
 *
 * - Cada hoyo que queda en un match pendiente se reparte 37,5 % gana A / 25 % se empata / 37,5 % gana B (match play
 *   neto: el hándicap ya empareja a los dos), partiendo de la ventaja actual. El match se cierra en cuanto la
 *   ventaja ya no se puede alcanzar (4&3): los hoyos que sobran no se juegan.
 * - Los matches pendientes se combinan (independientes); cada uno reparte su `valor` (1, 2 o 3): entero al que gana,
 *   la mitad a cada lado si termina igual.
 * - Gana la copa el lado que llega a `puntosParaGanarLaCopa` (la mitad + ½: 4 de 7). La fuente de ese umbral y de
 *   `valorDeMatch` es `copa-match-play`: acá no se repite.
 *
 * No es el GWI de match por hándicap (`gwi-match.ts`): aquí el modelo es parejo a propósito (es lo que se muestra
 * en el leaderboard de la copa, igual para todos los matches) y además necesita la probabilidad del empate.
 */

import { porcentajeDelGwi } from './gwi-porcentaje'
import { puntosEnJuegoDeLaCopa, puntosParaGanarLaCopa, valorDeMatch, type LadoDeCopa } from '../formats/copa-match-play'

/** Reparto de cada hoyo restante de un match pendiente (A / empate / B). */
export const REPARTO_DEL_HOYO_DE_COPA = { gana: 0.375, empata: 0.25, pierde: 0.375 } as const

export type MatchParaGwiDeCopa =
  /** Ya tiene resultado (cerrado, por cerrar o adjudicado): sus puntos están fijos. */
  | { valor?: number; resultado: LadoDeCopa | 'empate' }
  /** Por jugar o en juego: ventaja de A (+ = A arriba, − = B arriba) y hoyos que le quedan. */
  | { valor?: number; ventajaA: number; hoyosPorJugar: number }

export interface GwiDeLaCopa {
  /** Probabilidades crudas (0..1). */
  probA: number
  probB: number
  /** % para mostrar (`porcentajeDelGwi`). Empate = lo que no es de nadie (100 − A − B). */
  A: number
  B: number
  empate: number
  /** La copa ya tiene dueño (o terminó empatada): 100/0. */
  decidida: LadoDeCopa | 'empate' | null
  /** Suma de lo que valen los matches que aún no tienen resultado. */
  puntosPorJugar: number
}

/**
 * Distribución del resultado de un match pendiente: [gana A, empate, gana B]. `ventajaA` y `hoyosPorJugar` se
 * redondean a enteros no negativos (un dato raro nunca rompe el cálculo).
 */
export function resultadoDelMatchPendiente(ventajaA: number, hoyosPorJugar: number): [number, number, number] {
  const quedan = Math.max(0, Math.trunc(Number.isFinite(hoyosPorJugar) ? hoyosPorJugar : 0))
  const inicio = Math.trunc(Number.isFinite(ventajaA) ? ventajaA : 0)
  const { gana, empata, pierde } = REPARTO_DEL_HOYO_DE_COPA
  let d = new Map<number, number>([[inicio, 1]])
  for (let h = 0; h < quedan; h++) {
    const n = new Map<number, number>()
    const sumar = (v: number, p: number) => n.set(v, (n.get(v) ?? 0) + p)
    for (const [ventaja, p] of d) {
      // Cerrado: la ventaja ya no se alcanza con los hoyos que quedan.
      if (Math.abs(ventaja) > quedan - h) { sumar(ventaja, p); continue }
      sumar(ventaja + 1, p * gana)
      sumar(ventaja, p * empata)
      sumar(ventaja - 1, p * pierde)
    }
    d = n
  }
  let a = 0
  let t = 0
  for (const [ventaja, p] of d) {
    if (ventaja > 0) a += p
    else if (ventaja === 0) t += p
  }
  return [a, t, Math.max(0, 1 - a - t)]
}

const esTerminado = (m: MatchParaGwiDeCopa): m is { valor?: number; resultado: LadoDeCopa | 'empate' } => 'resultado' in m

/**
 * GWI de la copa. `decidida` es la del marcador oficial (`calcularCopaMatchPlay`): con ella el GWI es 100/0 (y
 * 0/100/0 si terminó empatada). Sin ella, nunca 100 % ni 0 % a quien todavía puede ganar.
 */
export function gwiDeLaCopa(matches: readonly MatchParaGwiDeCopa[], decidida: LadoDeCopa | 'empate' | null = null): GwiDeLaCopa {
  // Todo en medios puntos (enteros): sin errores de coma flotante en el umbral.
  const puntosEnJuego = puntosEnJuegoDeLaCopa(matches)
  const umbral = Math.round(puntosParaGanarLaCopa(puntosEnJuego) * 2)
  let fijosA = 0
  let fijosB = 0
  let porJugar = 0
  // Distribución de los medios puntos de A en los matches pendientes.
  let dist = new Map<number, number>([[0, 1]])
  for (const m of matches) {
    const v2 = valorDeMatch(m.valor) * 2
    if (esTerminado(m)) {
      if (m.resultado === 'A') fijosA += v2
      else if (m.resultado === 'B') fijosB += v2
      else { fijosA += v2 / 2; fijosB += v2 / 2 }
      continue
    }
    porJugar += v2
    const [pa, pt, pb] = resultadoDelMatchPendiente(m.ventajaA, m.hoyosPorJugar)
    const n = new Map<number, number>()
    for (const [x, p] of dist) {
      for (const [dx, q] of [[v2, pa], [v2 / 2, pt], [0, pb]] as const) {
        if (q > 0) n.set(x + dx, (n.get(x + dx) ?? 0) + p * q)
      }
    }
    dist = n
  }
  let probA = 0
  let probB = 0
  for (const [x, p] of dist) {
    if (fijosA + x >= umbral) probA += p
    else if (fijosB + (porJugar - x) >= umbral) probB += p
  }
  if (decidida) {
    probA = decidida === 'A' ? 1 : 0
    probB = decidida === 'B' ? 1 : 0
  }
  const A = porcentajeDelGwi(probA, !!decidida)
  const B = porcentajeDelGwi(probB, !!decidida)
  return {
    probA, probB, A, B,
    empate: decidida && decidida !== 'empate' ? 0 : Math.max(0, 100 - A - B),
    decidida,
    puntosPorJugar: porJugar / 2,
  }
}
