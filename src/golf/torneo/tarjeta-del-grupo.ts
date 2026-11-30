/**
 * src/golf/torneo/tarjeta-del-grupo.ts
 *
 * Lo que la tarjeta compartida de un grupo de torneo (`rondas_libres`) hereda del grupo y del torneo al iniciar,
 * fuera del formato (`formatoDeLaTarjetaDelGrupo`) y del hándicap de cada fila (`filaDeHandicapDeTorneo`).
 * FUENTE ÚNICA para `materializeGroupScorecard`; la usará también «Cambiar anotador» del panel por etapas.
 */

import { hoyosJugadosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { isSharedBallFormat } from '@/golf/formats'

/** Hoyos por los que puede salir un torneo (`tournaments_hoyo_inicio_check`). */
export const HOYOS_DE_SALIDA_DEL_TORNEO = [1, 10] as const
export type HoyoDeSalidaDelTorneo = (typeof HOYOS_DE_SALIDA_DEL_TORNEO)[number]

/** El hoyo de salida del torneo. Un torneo leído sin la columna (o con un valor fuera del CHECK) sale por el 1. */
export function hoyoDeSalidaDelTorneo(hoyoInicio: unknown): HoyoDeSalidaDelTorneo {
  return hoyoInicio === 10 ? 10 : 1
}

/**
 * FUENTE ÚNICA de «qué hoyos juega una ronda del torneo», en orden de juego: los de la tarjeta del grupo
 * (`hoyosJugadosDeLaRonda` sobre el hoyo de salida del torneo). Un torneo de 9 hoyos por el 10 juega [10..18]; uno por el
 * 1 juega [1..N], idéntico a lo que el board, el countback y `/api/game` asumían antes de existir el hoyo de salida.
 */
export function hoyosDeLaRondaDelTorneo(hoyoInicio: unknown, holeCount: number): number[] {
  return hoyosJugadosDeLaRonda(hoyoDeSalidaDelTorneo(hoyoInicio), holeCount)
}

/**
 * ¿Este torneo puede salir por el 10? Solo una ronda de 9 hoyos (la vuelta 10-18) en un formato de bola compartida
 * (scramble, foursome: el Padre-Hijo del LB Open). El board individual, la mejor bola, el match play, la TV y el
 * historial desde `hole_scores` todavía cuentan los hoyos desde el 1: hasta portarlos, `motivoHoyoDeSalida` los frena.
 */
export function puedeSalirPorElDiez(holeCount: number | null | undefined, formato: string | null | undefined): boolean {
  return holeCount === 9 && isSharedBallFormat(formato)
}

/**
 * Quién anota la tarjeta. Con anotador, `admin_mode` y `admin_user_id`: es la regla de `anotaLaRonda`
 * (`@/golf/ronda-libre/permisos`) para anotar por todos, y `puede_anotar_ronda` en SQL lo deja escribir aunque no
 * juegue en ese grupo (el anotador de una salida de dos parejas o de dos matches anota las dos tarjetas).
 * Sin anotador, como siempre: cada jugador anota su fila.
 */
export function anotacionDeLaTarjeta(anotadorUserId: string | null | undefined): {
  admin_mode: boolean
  admin_user_id: string | null
} {
  return anotadorUserId ? { admin_mode: true, admin_user_id: anotadorUserId } : { admin_mode: false, admin_user_id: null }
}
