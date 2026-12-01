// src/golf/ronda-libre/paso-de-hoyo.ts
//
// Cómo pasa de hoyo el scorer de grupo. FUENTE ÚNICA de las dos reglas:
//
// - Ronda libre (la de siempre): el número del hoyo sin anotar se ve en gris con el PAR, y «Siguiente» lo confirma
//   (guarda el par en quien no lo tocó). Un toque por hoyo para el que hizo par.
// - Tarjeta de torneo (LB-16, QA 29-nov; misión LB Open §P3b «sin valor por defecto»): el número arranca VACÍO y
//   «Siguiente» no inventa nada. Probado en el scorer de la pareja: 3 toques de «Siguiente» guardaron 3 pares que nadie
//   eligió, y en un torneo esos golpes van al leaderboard y a la tarjeta firmada. El anotador elige el valor (− = par−1,
//   tocar el número vacío = par, + = par+1: un toque, el mismo `(golpes ?? par) + delta` de siempre) y confirma (otro
//   toque): dos toques, el máximo de la misión (§3.6).

import { isSharedBallFormat, isTeamFormat } from '@/golf/formats'

/**
 * ¿El hoyo sin anotar arranca vacío y «Siguiente» frena en vez de guardar el par? Solo en la tarjeta de un torneo, y en
 * las tarjetas que tienen el número vacío: bola compartida (la pareja del Padre-Hijo) e individuales (el match del
 * Ryder). Mejor bola todavía no (su tarjeta muestra el par en gris): sigue como en ronda libre.
 */
export function pasoDeHoyoSinValorPorDefecto(input: { esTarjetaDeTorneo: boolean; formato: string | null | undefined }): boolean {
  if (!input.esTarjetaDeTorneo) return false
  return isSharedBallFormat(input.formato) || !isTeamFormat(input.formato)
}

/**
 * Equipos de bola compartida que confirman el hoyo y todavía no tienen golpes en él: los que «Siguiente» rellena con
 * el par en ronda libre y los que frena en un torneo. `noConfirman`: los de otro celular / sin reclamar (un celular
 * por equipo), que nunca se tocan desde aquí.
 */
export function equiposSinGolpesEnElHoyo<T extends { id: string; scores: Record<string, number | null | undefined> }>(
  equipos: readonly T[],
  hoyo: number,
  noConfirman: ReadonlySet<string>,
): T[] {
  const key = String(hoyo)
  return equipos.filter(eq => eq.scores[key] == null && !noConfirman.has(eq.id))
}
