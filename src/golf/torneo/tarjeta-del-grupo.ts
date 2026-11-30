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

/**
 * ¿Este torneo puede salir por el 10? Solo una ronda de 9 hoyos (la vuelta 10-18) en un formato de bola compartida
 * (scramble, foursome: el Padre-Hijo del LB Open). El board individual, la mejor bola, el match play, la TV y el
 * historial desde `hole_scores` todavía cuentan los hoyos desde el 1: hasta portarlos, `motivoHoyoDeSalida` los frena.
 */
export function puedeSalirPorElDiez(holeCount: number | null | undefined, formato: string | null | undefined): boolean {
  return holeCount === 9 && isSharedBallFormat(formato)
}

/**
 * FUENTE ÚNICA de «por qué hoyo sale de verdad una ronda del torneo». 10 solo si `tournaments.hoyo_inicio` es 10 Y el
 * torneo puede salir por el 10 (`puedeSalirPorElDiez`, el mismo predicado del gate de inicio); en cualquier otro caso
 * (sin la columna, un valor fuera del CHECK, o un 10 en un torneo que no puede salir por ahí) sale por el 1. Así un
 * lector no puede creer que sale por el 10 lo que el inicio nunca armó por el 10. `formato`: el RESUELTO
 * (`resolveFormatoJuego`); `holeCount`: los hoyos de la ronda.
 */
export function hoyoDeSalidaEfectivo(
  hoyoInicio: unknown,
  holeCount: number | null | undefined,
  formato: string | null | undefined,
): HoyoDeSalidaDelTorneo {
  return hoyoInicio === 10 && puedeSalirPorElDiez(holeCount, formato) ? 10 : 1
}

/**
 * FUENTE ÚNICA de «qué hoyos juega una ronda del torneo», en orden de juego: los de la tarjeta del grupo
 * (`hoyosJugadosDeLaRonda` sobre `hoyoDeSalidaEfectivo`). Un torneo de 9 hoyos en bola compartida por el 10 juega
 * [10..18]; cualquier otro juega [1..N], idéntico a lo que el board, el countback y `/api/game` asumían antes de
 * existir el hoyo de salida.
 */
export function hoyosDeLaRondaDelTorneo(
  hoyoInicio: unknown,
  holeCount: number,
  formato: string | null | undefined,
): number[] {
  return hoyosJugadosDeLaRonda(hoyoDeSalidaEfectivo(hoyoInicio, holeCount, formato), holeCount)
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

/**
 * FUENTE ÚNICA de «el torneo juega con tarjetas de grupo»: algún grupo ya tiene su ronda compartida
 * (`tournament_groups.ronda_libre_id`, la arma el inicio). En ese camino se anota SOLO en esas rondas (es lo que leen
 * el leaderboard, el en vivo y la copa); `hole_scores` (scorer `/torneo/[slug]/score`, scoring del organizador) no
 * cuenta y `/api/game` lo rechaza. Sin ninguna, el torneo sigue en el camino legacy por jugador.
 */
export function juegaConTarjetasDeGrupo(grupos: ReadonlyArray<{ ronda_libre_id?: string | null }>): boolean {
  return grupos.some((g) => g.ronda_libre_id != null)
}
