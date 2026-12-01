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
import type { MatchResult } from '@/golf/formats/match-play'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import type { HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { hoyosQueNoSeRellenan } from './hoyos-sin-rellenar'
import { scoreDelHoyo, type ScoresDeTarjeta } from './tarjeta-historica'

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

/**
 * Cierre de una tarjeta de torneo (Finalizar / «Terminar mi equipo»): el PRIMER hoyo, en orden de juego, con alguna
 * tarjeta que el cierre rellenaría con par, y cuáles son. `null` = se puede cerrar sin inventar golpes.
 *
 * En ronda libre el cierre completa con par todo hoyo sin anotar (`completarHoyosSinMarcarConPar`,
 * `completarEquiposConPar`); en un torneo eso inventaría golpes en un resultado oficial, así que el scorer frena y
 * lleva al hoyo que falta. Por eso esta función replica EXACTAMENTE lo que el cierre rellenaría:
 * - bola compartida: los equipos que este celular confirma sin golpes en el hoyo (`equiposSinGolpesEnElHoyo`);
 * - individuales: el hoyo sin score que NO está en `hoyosQueNoSeRellenan` (no frena por los hoyos que el match ya no
 *   jugó, 4&3, ni por retiros o X de Skins; en un juego con plata, solo el hoyo en pantalla).
 */
export function primerHoyoQueElCierreRellenaria(input: {
  formato: string | null | undefined
  ordenHoyos: readonly number[]
  equipos: ReadonlyArray<{ id: string; scores: Record<string, number | null | undefined> }>
  noConfirman: ReadonlySet<string>
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  matchResult: MatchResult | null
  retiros?: Readonly<Record<string, number>> | null
  fuera?: Readonly<Record<string, HoyosFuera | undefined>>
  hoyoEnPantalla: number
}): { hoyo: number; faltan: string[] } | null {
  const { formato, ordenHoyos } = input
  let faltanEn: (hoyo: number) => string[]
  if (isSharedBallFormat(formato)) {
    faltanEn = hoyo => equiposSinGolpesEnElHoyo(input.equipos, hoyo, input.noConfirman).map(e => e.id)
  } else {
    const noRellenar = new Map(input.jugadores.map(j => [j.id, hoyosQueNoSeRellenan({
      matchResult: input.matchResult, jugadores: input.jugadores, jugadorId: j.id, retiros: input.retiros ?? undefined,
      ordenHoyos, esTimba: esJuegoConPlata(formato), hoyoEnPantalla: input.hoyoEnPantalla, scores: input.scores, fuera: input.fuera,
    })]))
    faltanEn = hoyo => input.jugadores
      .filter(j => scoreDelHoyo(input.scores[j.id] ?? {}, hoyo) === undefined && !noRellenar.get(j.id)?.includes(hoyo))
      .map(j => j.id)
  }
  for (const hoyo of ordenHoyos) {
    const faltan = faltanEn(hoyo)
    if (faltan.length > 0) return { hoyo, faltan }
  }
  return null
}
