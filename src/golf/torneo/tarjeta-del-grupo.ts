/**
 * src/golf/torneo/tarjeta-del-grupo.ts
 *
 * Lo que la tarjeta compartida de un grupo de torneo (`rondas_libres`) hereda del grupo y del torneo al iniciar,
 * fuera del formato (`formatoDeLaTarjetaDelGrupo`) y del hándicap de cada fila (`filaDeHandicapDeTorneo`).
 * FUENTE ÚNICA para `materializeGroupScorecard`; la usará también «Cambiar anotador» del panel por etapas.
 */

import { hoyosJugadosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { hcpPctDelTorneo } from '@/golf/core/playing-handicap'
import { isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { juegaConPuntosPropios, tablaStablefordDelTorneo } from '@/golf/formats/tabla-stableford'
import { filaDeHandicapDeTorneo, type InscritoParaTarjeta } from '@/golf/ronda-libre/handicap-tarjeta-de-torneo'
import { teeDeLaTarjetaDeTorneo, type ContextoTeesDelTorneo } from '@/golf/ronda-libre/tee-de-la-tarjeta-de-torneo'
import type { PlayerForCourseHcp } from '@/golf/core/compute-player-course-hcp'

/** Hoyos por los que puede salir un torneo (`tournaments_hoyo_inicio_check`). */
export const HOYOS_DE_SALIDA_DEL_TORNEO = [1, 10] as const
export type HoyoDeSalidaDelTorneo = (typeof HOYOS_DE_SALIDA_DEL_TORNEO)[number]

/**
 * ¿Este torneo puede salir por el 10? Solo una ronda de 9 hoyos (la vuelta 10-18) en un formato de bola compartida
 * (scramble, foursome: el Padre-Hijo del LB Open). El board individual, la mejor bola, el match play y el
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

/**
 * Lo que la tarjeta del grupo hereda del torneo para PUNTUAR. Las columnas van sin `?` a propósito: un caller que no
 * seleccione `hcp_pct` u `hoyo_inicio` no compila, en vez de puntuar al 100 % o por el 1 en silencio.
 */
export interface TorneoDeLaTarjeta {
  tees: string | null | undefined
  hoyo_inicio: number | null | undefined
  hcp_pct: number | null | undefined
  modo_juego: string | null | undefined
  formato_juego?: string | null
  format?: string | null
  /** `tournaments.stableford_points`: la tarjeta copia la tabla propia del torneo. Ausente sin la columna (oficial). */
  stableford_points?: unknown
}

/** La ronda del torneo que juega la tarjeta (`fetchRoundPlayConfig`): su cancha y sus hoyos. */
export interface RondaDeLaTarjeta {
  courseId: string | null
  holeCount: number
}

/**
 * FUENTE ÚNICA de las columnas de `rondas_libres` que deciden el hándicap con que puntúa la tarjeta de un grupo:
 * cancha, tee global, hoyos, hoyo de salida y porcentaje. La usan el inicio (`materializeGroupScorecard`) y el panel
 * (`hcpDeJuegoDeLosInscritos`, el HCP de juego que se muestra en Grupos): lo que se muestra es lo que se juega.
 */
export function rondaDeLaTarjetaDelGrupo(t: TorneoDeLaTarjeta, ronda: RondaDeLaTarjeta) {
  return {
    course_id: ronda.courseId,
    tees: t.tees || 'blanco',
    holes: ronda.holeCount,
    hoyo_inicio: hoyoDeSalidaEfectivo(t.hoyo_inicio, ronda.holeCount, resolveFormatoJuego(t)),
    // Handicap de juego: el % con que puntúa la tarjeta (scramble/foursome y gross → 100).
    hcp_pct: hcpPctDelTorneo(t),
    // Los puntos Stableford propios del torneo (`rondas_libres.stableford_points`, los leen las vistas de ronda libre con
    // `tablaStablefordDeLaRonda`). Con la oficial la columna no se nombra: una base sin la migración inicia igual.
    ...(juegaConPuntosPropios(t) ? { stableford_points: tablaStablefordDelTorneo(t) } : {}),
  }
}

/** Columnas de tee y hándicap de la fila (`ronda_libre_jugadores`). */
export type FilaDeLaTarjetaDelInscrito = { tees: string | null; handicap?: number | null; handicap_de_inscripcion?: true }

/**
 * FUENTE ÚNICA de la fila de un inscrito en la tarjeta de su grupo: su tee (`teeDeLaTarjetaDeTorneo`, LB-24; sin
 * contexto o sin resolver, hereda el de la ronda) y su hándicap (`filaDeHandicapDeTorneo`). Mismo uso que
 * `rondaDeLaTarjetaDelGrupo`.
 */
export function filaDeLaTarjetaDelInscrito(
  player: InscritoParaTarjeta & Pick<PlayerForCourseHcp, 'tee_id' | 'categories' | 'genero'>,
  hcpCalcMode: string | null | undefined,
  teamFormat: boolean,
  teesDelTorneo: ContextoTeesDelTorneo | null | undefined,
): FilaDeLaTarjetaDelInscrito {
  return {
    tees: teesDelTorneo ? teeDeLaTarjetaDeTorneo(player, teesDelTorneo)?.nombre ?? null : null,
    ...filaDeHandicapDeTorneo(player, hcpCalcMode, teamFormat),
  }
}
