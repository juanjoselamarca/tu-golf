// src/golf/ronda-libre/hoyos-cerrados-del-grupo.ts
//
// ¿Qué hoyos cerró TODO el grupo? Fuente única del ✓ de la fila de hoyos del scorer, del hoyo en que se retoma y del
// resumen por hoyo que reciben quienes siguen la ronda (`pushRoundUpdate`: un aviso por hoyo cerrado, no uno por cada
// guardado).

import { isSharedBallFormat } from '@/golf/formats'
import { estaRetiradoEn } from '@/golf/formats/personalizado/retiro'
import type { HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { grupoAlDiaEnHoyo } from './hoyos-sin-rellenar'
import type { ScoresDeTarjeta } from './tarjeta-historica'

export interface TarjetasDelGrupo {
  formato: string | null | undefined
  ordenHoyos: readonly number[]
  /** Individuales: las tarjetas de los jugadores. */
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  /** Bola compartida (scramble, foursome): el puntaje es del equipo. */
  equipos: ReadonlyArray<{ id: string; scores: Readonly<Record<string, number | null | undefined>> }>
  /** Jugador → hoyo desde el que no juega (retiro de la Timba o WD de un torneo). */
  retiros?: Readonly<Record<string, number>> | null
  /** Pareja de bola compartida → hoyo desde el que no juega (WD de todos sus miembros en un torneo). */
  equiposRetirados?: Readonly<Record<string, number>> | null
  /** Skins: hoyos con X de cada jugador (la X es un hoyo anotado). */
  fuera?: Readonly<Record<string, HoyosFuera | undefined>>
}

/**
 * El hoyo tiene número en todas las tarjetas que lo juegan: golpes, X, hoyo dado en un match. Un retirado no lo frena.
 * El par en gris no es un número: el hoyo se cierra cuando «Siguiente» lo guarda.
 */
export function hoyoCerradoPorElGrupo(g: TarjetasDelGrupo, hoyo: number): boolean {
  if (isSharedBallFormat(g.formato)) {
    const enJuego = g.equipos.filter(e => !estaRetiradoEn(g.equiposRetirados?.[e.id], hoyo, g.ordenHoyos))
    return enJuego.length > 0 && enJuego.every(e => e.scores[String(hoyo)] != null)
  }
  return g.jugadores.length > 0 && grupoAlDiaEnHoyo({ ...g, hoyo })
}

/**
 * Cuántos hoyos de la ronda cerró el grupo. Es el «Thru» del resumen: un hoyo saltado con el par en gris no cuenta, y
 * los que siguen sí (el resumen sale con el próximo «Siguiente», no espera a que alguien vuelva al saltado). Los hoyos
 * que un match decidido ya no juega no se cierran nunca: el resultado final los cubre.
 */
export function hoyosCerradosPorElGrupo(g: TarjetasDelGrupo): number {
  return g.ordenHoyos.filter(h => hoyoCerradoPorElGrupo(g, h)).length
}
