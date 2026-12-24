// src/golf/ronda-libre/paso-de-hoyo.ts
//
// Cómo pasa de hoyo el scorer de grupo. FUENTE ÚNICA de las dos reglas:
//
// - El hoyo en pantalla, en TODAS las tarjetas (ronda libre, torneo, copa): el número sin anotar se ve en gris con el
//   PAR y «Siguiente» lo confirma (guarda el par en quien no lo tocó; − y + parten del par). Un toque por hoyo para el
//   que hizo par. Inbox de Juanjo 08-dic (LB Open): la tarjeta de torneo partía vacía («—», LB-16) y no se parecía al
//   resto de la app; ahora es la misma en todos los modos de anotar.
// - El cierre de una tarjeta de torneo (Finalizar / «Terminar mi equipo», `elCierreFrenaHoyosSinGolpes`): confirma el
//   hoyo en pantalla igual que «Siguiente», pero NO rellena con par los hoyos que nadie confirmó (saltados con la fila
//   de hoyos o el swipe): frena y lleva al primero (`primerHoyoQueElCierreRellenaria`). En un torneo esos golpes van al
//   leaderboard y a la tarjeta firmada. En ronda libre el cierre completa con par, como siempre.

import { isSharedBallFormat, isTeamFormat } from '@/golf/formats'
import type { MatchResult } from '@/golf/formats/match-play'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import type { HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { hoyosQueNoSeRellenan, jugadoresQueSiguienteRellena } from './hoyos-sin-rellenar'
import { hoyoSaltadoDelCruce, type CierreDelCruce } from './cierre-del-cruce'
import type { ScoresDeTarjeta } from './tarjeta-historica'

/**
 * ¿El cierre frena en vez de rellenar con par los hoyos que nadie confirmó? Solo en la tarjeta de un torneo, en bola
 * compartida (la pareja del Padre-Hijo) e individuales (el match del Ryder). Mejor bola todavía no: su cierre completa
 * con par como en ronda libre.
 */
export function elCierreFrenaHoyosSinGolpes(input: { esTarjetaDeTorneo: boolean; formato: string | null | undefined }): boolean {
  if (!input.esTarjetaDeTorneo) return false
  return isSharedBallFormat(input.formato) || !isTeamFormat(input.formato)
}

/**
 * Equipos de bola compartida que confirman el hoyo y todavía no tienen golpes en él: los que «Siguiente» rellena con
 * el par (también en un torneo) y los que el cierre de un torneo mira en los hoyos de atrás. `noConfirman`: los de otro celular / sin reclamar (un celular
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

/** Lo que el scorer sabe de la tarjeta para decidir qué falta en un hoyo. */
export interface TarjetaDelPaso {
  formato: string | null | undefined
  ordenHoyos: readonly number[]
  equipos: ReadonlyArray<{ id: string; scores: Record<string, number | null | undefined> }>
  /** Equipos que este celular no confirma: `noConfirmanElHoyo` para el hoyo en pantalla, `sinParAutomatico` al cerrar. */
  noConfirman: ReadonlySet<string>
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  matchResult: MatchResult | null
  retiros?: Readonly<Record<string, number>> | null
  fuera?: Readonly<Record<string, HoyosFuera | undefined>>
  hoyoEnPantalla: number
  /** Tarjeta de un cruce de llave (`cierreDelCruce`); null o sin él, no lo es. */
  cruce?: CierreDelCruce | null
}

/**
 * ¿El hoyo NO espera golpes de este jugador? Los hoyos que el cierre no rellena (`hoyosQueNoSeRellenan`): el match ya
 * decidido (3&2: el 8 y el 9 de un Ryder a 9 no se juegan), retiros y X de Skins. Individuales; en bola compartida
 * no aplica.
 */
export function hoyoSinJugarDelJugador(t: TarjetaDelPaso, jugadorId: string, hoyo: number): boolean {
  return hoyosQueNoSeRellenan({
    matchResult: t.matchResult, jugadores: t.jugadores, jugadorId, retiros: t.retiros ?? undefined, ordenHoyos: t.ordenHoyos,
    esTimba: esJuegoConPlata(t.formato), hoyoEnPantalla: t.hoyoEnPantalla, scores: t.scores, fuera: t.fuera,
  }).includes(hoyo)
}

/**
 * Tarjetas (equipos o jugadores) a las que les faltan los golpes de `hoyo` en una tarjeta de torneo: exactamente las que
 * el par automático rellenaría. FUENTE ÚNICA del cierre frenado y su marca roja (vuelta 2 Fable: el freno miraba
 * `jugadoresQueSiguienteRellena` sin el match y frenaba en el 9 de un match cerrado 3&2).
 * - bola compartida: los equipos que este celular confirma sin golpes (`equiposSinGolpesEnElHoyo`);
 * - individuales: sin score (ni X, ni retiro en un juego con plata: `jugadoresQueSiguienteRellena`) y en un hoyo que
 *   sí espera golpes (`hoyoSinJugarDelJugador`).
 */
export function tarjetasQueFaltanEnElHoyo(t: TarjetaDelPaso & { hoyo: number }): string[] {
  if (isSharedBallFormat(t.formato)) return equiposSinGolpesEnElHoyo(t.equipos, t.hoyo, t.noConfirman).map(e => e.id)
  return jugadoresQueSiguienteRellena({
    formato: t.formato, jugadores: t.jugadores, scores: t.scores, hoyo: t.hoyo, retiros: t.retiros, ordenHoyos: t.ordenHoyos, fuera: t.fuera,
  }).filter(id => !hoyoSinJugarDelJugador(t, id, t.hoyo))
}

/**
 * Cierre de una tarjeta de torneo (Finalizar / «Terminar mi equipo»): el PRIMER hoyo, en orden de juego, con alguna
 * tarjeta que el cierre rellenaría con par sin que nadie lo confirmara, y cuáles son. `null` = se puede cerrar.
 *
 * El hoyo en pantalla no cuenta: el cierre lo confirma igual que «Siguiente» (el par gris que el anotador está viendo).
 * Los demás hoyos sin golpes son hoyos que nadie confirmó; en ronda libre el cierre los completa con par
 * (`completarHoyosSinMarcarConPar`, `completarEquiposConPar`), en un torneo eso inventaría golpes en un resultado
 * oficial, así que el scorer frena y lleva al hoyo que falta. Misma regla de «qué falta» que la marca
 * (`tarjetasQueFaltanEnElHoyo`) con `noConfirman` = `sinParAutomatico` (los equipos que el cierre no rellena).
 *
 * Cruce de llave sin terminar (`cruce.sinTerminar`): el cierre no rellena nada, así que frena solo en un hoyo SALTADO
 * (`hoyoSaltadoDelCruce`, con golpes después); si el match se dejó, no frena y la hoja pregunta si se cierra sin terminar.
 */
export function primerHoyoQueElCierreRellenaria(t: TarjetaDelPaso): { hoyo: number; faltan: string[] } | null {
  if (t.cruce?.sinTerminar) return hoyoSaltadoDelCruce({ ...t, faltanEn: hoyo => tarjetasQueFaltanEnElHoyo({ ...t, hoyo }) })
  for (const hoyo of t.ordenHoyos) {
    if (hoyo === t.hoyoEnPantalla) continue
    const faltan = tarjetasQueFaltanEnElHoyo({ ...t, hoyo })
    if (faltan.length > 0) return { hoyo, faltan }
  }
  return null
}
