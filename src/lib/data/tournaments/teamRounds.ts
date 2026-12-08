// src/lib/data/tournaments/teamRounds.ts
//
// Productor de equipos al iniciar un torneo de formato por equipos. En el modelo
// elegido por PM (PR #85) el grupo de salida ES el equipo, así que al arrancar
// el torneo cada grupo necesita su `ronda_equipos` + `ronda_equipo_jugadores`
// para que (a) el scorer en cancha (score-grupo) enganche el scoring de equipo
// y (b) el leaderboard de equipos tenga datos que mostrar.
//
// GAP que cierra (02-jun): `handleStartTournament` creaba `rondas_libres` +
// `ronda_libre_jugadores` pero NUNCA `ronda_equipos` → los 4 torneos scramble en
// prod tenían 0 equipos y el leaderboard salía vacío. Ver
// project_wizard_equipos_roto (memoria) y el flujo espejo en
// `api/ronda-libre/create/route.ts`.
//
// Handicap de equipo (PR-C): sale de la fuente canónica
// (`handicapDeEquipo`, src/golf/formats/team-handicap.ts) aplicada sobre el
// course handicap SIN redondear de cada jugador, con la MISMA cadena que su
// handicap individual en el torneo (`courseHandicapSinRedondearDelTorneo`).

import { hcpVisibleEnLosHoyosQueSeJuegan } from '@/golf/torneo/hcp-visible-del-torneo'
import { TEAM_FORMAT_KEYS, isTeamFormat } from '@/golf/formats'
import {
  handicapDeEquipo,
  handicapDeEquipoSinRedondear,
  redondearEquipo,
  type HandicapsDeEquipo,
  type TeamHandicapConfig,
} from '@/golf/formats/team-handicap'
import {
  courseHandicapSinRedondearDelTorneo,
  esModoHcpWhs,
  handicapInscrito,
  type PlayerForCourseHcp,
} from '@/golf/core/compute-player-course-hcp'
import type { LegacyHcpContext } from '@/golf/leaderboard/types'
import { hoyosDeLaRonda, mitadJugada } from '@/golf/core/hoyos-jugados'
import type { HoyoDeSalidaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'

/**
 * Formatos por equipos con scoring en cancha FUNCIONAL: `score-grupo` carga
 * `teamEquipos` y los renderiza para los tres.
 *
 * - `scramble` / `foursome`: una sola bola por equipo → score COMPARTIDO en
 *   `ronda_equipos.scores`. El productor almacena `handicap_equipo` (completo,
 *   18 hoyos) y `handicap_equipo_juego` (el que puntúa en los hoyos de la ronda).
 * - `best_ball`: cada jugador su bola → score INDIVIDUAL en `ronda_libre_jugadores`.
 *   `ronda_equipos` se materializa SÓLO para la membresía (qué jugadores forman el
 *   equipo); su `scores` queda vacío y ambos handicaps de equipo son `null` (cada
 *   jugador juega con su propio handicap de juego: course handicap × `hcp_pct`). El
 *   scorer (`BestBallTeamCard`) y el leaderboard (`fetchBestBallTeams` → `calcularBestBall`) leen los scores
 *   individuales y toman la mejor bola neta por hoyo. Ver score-grupo/page.tsx:253.
 *
 * best_ball se habilitó (03-jun) una vez que score-grupo carga `teamEquipos` para
 * él y el leaderboard público lo computa end-to-end. Antes quedaba fuera para no
 * dejar el scorer en blanco (cargaba 0 equipos y ocultaba el scoring individual).
 */
/** Formatos que el productor materializa como equipos. Alias del canónico (golf/formats, category 'team'). */
export const PRODUCER_TEAM_FORMATS = TEAM_FORMAT_KEYS

/** True si el productor debe materializar equipos + setear formato_juego. */
export function isProducerTeamFormat(format: string | null | undefined): boolean {
  return isTeamFormat(format)
}

// El tipo es de golf (lo produce también el equipo con hándicap del club, src/golf/ronda-libre/equipos-de-club.ts).
export type { HandicapsDeEquipo }

/**
 * Lo que el handicap de equipo necesita de la ronda 1, leído UNA vez (`fetchContextoHcpDeEquipos`, para el inicio, la
 * corrección del hándicap y colocar un inscrito en juego): el contexto del gate WHS (modo, tees, ratings), el par de la
 * ronda, sus hoyos y su hoyo de salida EFECTIVO (`hoyoDeSalidaEfectivo`). Hoyos y salida van acá, y no como argumentos
 * sueltos de `handicapsDeEquipoDelGrupo`, para que ningún camino pueda omitirlos y medir un 9 por el 10 con los
 * ratings de la ida. Es el mismo contexto que usa el board para el handicap individual.
 */
export interface ContextoHcpDeEquipos {
  ctx: LegacyHcpContext
  /** Par de los hoyos que juega la ronda (`parDeLaRondaDelTorneo` con `hoyoInicio`). */
  parTotal: number
  /** Par de una ronda de 18 en la misma cancha: mide el handicap completo. */
  parDe18Hoyos: number
  /** Hoyos de la ronda 1 (`fetchRoundPlayConfig`). */
  holeCount: number
  /** Hoyo de salida efectivo: un 9 por el 10 mide el de juego con los ratings de la vuelta (`back_*`). */
  hoyoInicio: HoyoDeSalidaDelTorneo
}

/**
 * Handicaps de equipo de un grupo al iniciar el torneo.
 *
 * - Modo WHS: el % de equipo (oficial o personalizado, `handicap`) se aplica al
 *   course handicap sin redondear de cada jugador, con su tee. `completo` se
 *   mide sobre 18 hoyos; `juego`, sobre los hoyos de la ronda (en 9 hoyos usa
 *   los ratings de 9: WHS 6.1b). En 18 hoyos son el mismo número.
 * - Modo raw/legacy: lo inscrito ya es un course handicap de 18 hoyos (la
 *   inscripción lo convierte con los ratings de 18); `completo` se calcula con
 *   eso y `juego` queda `null` (el motor lo parte como siempre lo hizo).
 * - best ball y formatos sin handicap de equipo → `{ null, null }`.
 *
 * `null` también si el tamaño no tiene asignación o el personalizado no calza
 * con los jugadores: `motivoParaNoIniciar` bloquea esos casos antes de llegar acá.
 *
 * `contexto` (`ContextoHcpDeEquipos`): `parTotal`, `holeCount` y `hoyoInicio` son los de la ronda; `parDe18Hoyos`,
 * el de una ronda de 18 en la misma cancha (ambos de `parDeLaRondaDelTorneo`: una cancha de 9 se recorre dos veces).
 * Una ronda de 9 por el 10 mide el de juego con los ratings de la vuelta (`back_*`) y su `parTotal` es el de 10-18.
 */
export function handicapsDeEquipoDelGrupo(args: {
  formato: string | null | undefined
  members: readonly PlayerForCourseHcp[]
  handicap: TeamHandicapConfig | null | undefined
  contexto: ContextoHcpDeEquipos
}): HandicapsDeEquipo {
  const { formato, members, handicap } = args
  const { ctx, parTotal, holeCount, parDe18Hoyos, hoyoInicio } = args.contexto
  const torneo = { tees: ctx.tees, courses: ctx.course }
  const mitad = mitadJugada(hoyosDeLaRonda(hoyoInicio, holeCount)) ?? 'front'
  const equipoEn = (par: number, hoyos: number) =>
    handicapDeEquipo(
      formato,
      members.map((p) => courseHandicapSinRedondearDelTorneo(ctx.mode, p, torneo, ctx.courseTees, par, hoyos, mitad)),
      handicap,
    )

  // Ronda de menos de 18: el completo se mide con el par de 18 hoyos (de 18 o
  // de 9 recorrida dos veces), no con el de la media vuelta que se juega.
  const completo = holeCount >= 18 ? equipoEn(parTotal, holeCount) : equipoEn(parDe18Hoyos, 18)
  if (completo == null) return { completo: null, juego: null }
  if (!esModoHcpWhs(ctx.mode)) return { completo, juego: null }
  const juego = holeCount >= 18 ? completo : equipoEn(parTotal, holeCount)
  // Copa de 9 hoyos del LB Open (excepción Juanjo 8-dic, `hcpVisibleEnLosHoyosQueSeJuegan`): el número que se muestra
  // (`completo`, `ronda_equipos.handicap_equipo`) es el de los 9 que se juegan, el mismo que reparte los golpes. Así
  // cada pantalla que muestra el de la pareja muestra lo que recibe, sin saber del torneo (lo mismo que ya hace el
  // equipo de club: los dos números iguales).
  if (hcpVisibleEnLosHoyosQueSeJuegan({ hole_count: holeCount, formato_juego: formato })) {
    return juego == null ? { completo: null, juego: null } : { completo: juego, juego }
  }
  return { completo, juego }
}

/**
 * Handicaps de equipo de una pareja cuyo hándicap escribió el comité (`tournament_groups.handicap_comite`, LB Open).
 *
 * EXCEPCIÓN, copas de 9 hoyos del LB Open (`hcpVisibleEnLosHoyosQueSeJuegan`, Juanjo 8-dic): el comité escribe el de
 * los 9 que se juegan y `completo` y `juego` son ese número. Fuera de ellas:
 *
 * El comité escribe SIEMPRE el número de 18 hoyos, el mismo que se ve en toda la app (regla de Juanjo 12-nov: nunca
 * un HCP partido en 2). `completo` es ese número tal cual. En una ronda de menos de 18 hoyos, `juego` NO es la mitad
 * (decisión de Juanjo 02-dic): sale de la dificultad de los hoyos que se juegan, con la misma cadena WHS que el
 * hándicap calculado de esa pareja (sus tees, la mitad jugada y sus ratings de 9, `handicapsDeEquipoDelGrupo`).
 *
 * Cómo: el equipo calculado es lineal en el índice de sus jugadores (WHS 6.1: CH = índice × slope/113 + CR − par; en
 * 9 hoyos, índice/2 × slope9/113 + CR9 − par9). El número del comité se lee como un corrimiento parejo del índice de
 * los dos jugadores que lleva el equipo de 18 hoyos de su valor calculado al del comité, y ese mismo corrimiento se
 * aplica en los hoyos de la ronda. Consecuencias:
 *  - si el comité escribe el mismo número que el calculado, `juego` sale igual al calculado de la ronda salvo un golpe
 *    por redondeo (el calculado se redondea a 18 antes; aquí se parte del sin redondear). Volver al calculado desde el
 *    panel («Usar calculado») borra el número del comité y juega exactamente el calculado;
 *  - con los dos jugadores en el mismo tee los índices se cancelan: el resultado depende de ratings y par de los hoyos
 *    jugados. Con tees distintos, cada índice mueve un poco el peso de cada tee. Un jugador sin índice cuenta como 0.
 *
 * Modo raw/legacy: `juego` null, como el equipo calculado de ese modo (el motor lo parte como siempre). `null` en los
 * dos si el equipo no tiene hándicap calculable con la configuración: el inicio no arma un equipo así.
 */
export function handicapsDeEquipoDelComite(args: {
  comite: number
  formato: string | null | undefined
  members: readonly PlayerForCourseHcp[]
  handicap: TeamHandicapConfig | null | undefined
  contexto: ContextoHcpDeEquipos
}): HandicapsDeEquipo {
  const { comite, formato, members, handicap } = args
  const { ctx, parTotal, holeCount, parDe18Hoyos, hoyoInicio } = args.contexto
  if (holeCount >= 18) return { completo: comite, juego: comite }
  // Copa de 9 hoyos del LB Open (excepción Juanjo 8-dic): el comité escribe el de los 9 que se juegan y se juega tal
  // cual, en cualquier modo. Se muestra ese mismo número.
  if (hcpVisibleEnLosHoyosQueSeJuegan({ hole_count: holeCount, formato_juego: formato })) return { completo: comite, juego: comite }
  if (!esModoHcpWhs(ctx.mode)) return { completo: comite, juego: null }
  const torneo = { tees: ctx.tees, courses: ctx.course }
  const mitad = mitadJugada(hoyosDeLaRonda(hoyoInicio, holeCount)) ?? 'front'
  // Equipo sin redondear con el índice de cada jugador corrido en `delta` (sin índice = 0). Se baja un golpe y no se
  // sube: subir podría topar el índice máximo (54) y aplanar la pendiente.
  const equipoEn = (delta: number, par: number, hoyos: number) =>
    handicapDeEquipoSinRedondear(
      formato,
      members.map((p) =>
        courseHandicapSinRedondearDelTorneo(
          ctx.mode,
          { ...p, handicap_at_registration: handicapInscrito(p) + delta },
          torneo,
          ctx.courseTees,
          par,
          hoyos,
          mitad,
        ),
      ),
      handicap,
    )
  const de18 = equipoEn(0, parDe18Hoyos, 18)
  const de18Menos1 = equipoEn(-1, parDe18Hoyos, 18)
  const enRonda = equipoEn(0, parTotal, holeCount)
  const enRondaMenos1 = equipoEn(-1, parTotal, holeCount)
  if (de18 == null || de18Menos1 == null || enRonda == null || enRondaMenos1 == null) return { completo: null, juego: null }
  const pendiente18 = de18 - de18Menos1
  if (!(pendiente18 > 0)) return { completo: null, juego: null }
  const juego = enRonda + ((comite - de18) * (enRonda - enRondaMenos1)) / pendiente18
  return { completo: comite, juego: redondearEquipo(juego) }
}
