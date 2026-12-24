import type { MatchResult } from '@/golf/formats/match-play'
import { estaRetiradoEn, hoyosNoJugadosPorRetiro } from '@/golf/formats/personalizado/retiro'
import { hoyosSinTerminarDeJugador } from './match-de-la-ronda'
import { scoreDelHoyo, type ScoresDeTarjeta } from './tarjeta-historica'
import { estaFueraDelHoyo, hoyosConX, type HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { ganoElHoyoPorConcesion } from './hoyo-dado'
import type { CierreDelCruce } from './cierre-del-cruce'

/**
 * Hoyos de un jugador que NO se rellenan con par al cerrar ni al pasar de hoyo. Fuente única para el scorer de
 * grupo (aviso "se marcan como par", `goToNextHole` y el cierre):
 * - match play: los hoyos que el match ya no jugó (terminó antes, 4&3);
 * - Timba libre: los hoyos desde que el jugador se retiró. Rellenarlos con par le daría hoyos jugados que no jugó
 *   (el motor cuenta como jugado todo hoyo con score);
 * - Timba libre al cerrar: TODOS menos el hoyo en pantalla. Regla de Juanjo (26-oct): un hoyo sin score al cerrar
 *   es "no jugó" y quien no anotó lo pierde; un par inventado le regalaría el hoyo. El hoyo en pantalla se
 *   rellena (es el par gris que el anotador está viendo, igual que "Siguiente": bug del 30-abr) SOLO si alguien
 *   que sigue jugando ya lo anotó (`hoyoEnPantallaQueSeRellenaEnLaTimba`); si nadie lo tocó, no se jugó.
 * - Skins: los hoyos con X («Fuera del hoyo»). La X es un valor anotado, no un hueco: un par ahí inventaría golpes.
 * - match play: el hoyo que el rival le dio (`ganoElHoyoPorConcesion`): completo sin golpes.
 * - cruce de una llave (`cruce`, de `cierreDelCruce`) con el match sin terminar: NINGUNO, salvo el último hoyo en
 *   pantalla que el cierre confirma (`hoyoConfirmado`). Un par inventado puede darle un ganador a un match abandonado
 *   (con golpes de ventaja, los hoyos rellenados los gana el que recibe) y la reconciliación lo avanzaría solo; sin
 *   terminar, lo decide el comité (decisión 'comite'). La hoja de Finalizar lo dice (`hojaFinalizarGrupo`).
 */
export function hoyosQueNoSeRellenan(input: {
  matchResult: MatchResult | null
  jugadores: ReadonlyArray<{ id: string }>
  jugadorId: string
  /** `VistaDelJuego.retiros` (jugadorId → hoyo desde el que se retiró); vacío fuera de una Timba. */
  retiros?: Readonly<Record<string, number>>
  ordenHoyos: readonly number[]
  /** Timba libre: solo se rellena `hoyoEnPantalla` (si el jugador no se retiró antes). */
  esTimba?: boolean
  /** Hoyo que muestra el scorer al cerrar. Sin él (o fuera de la ronda), en una Timba no se rellena ninguno. */
  hoyoEnPantalla?: number
  /** Scores de todos los jugadores. En una Timba deciden si el hoyo en pantalla se jugó; sin ellos, no se rellena. */
  scores?: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  /**
   * Skins: hoyos con X de TODO el grupo (jugadorId → hoyos). Del grupo y no solo de este jugador: una X de otro
   * también hace que el hoyo en pantalla se haya jugado. Es la misma entrada que `hoyosQueQuedanSinJugarEnLaTimba`
   * (lo que avisa la hoja): si el cierre viera solo la X propia, la hoja callaría y el cierre dejaría el hoyo vacío.
   */
  fuera?: FueraDelGrupo
  /**
   * La tarjeta es la de un cruce de una llave de match play: cómo queda al cerrar (`cierreDelCruce`). Explícito y no
   * deducido del formato: la misma tarjeta de match play fuera de una llave sigue rellenando como siempre.
   */
  cruce?: Pick<CierreDelCruce, 'sinTerminar' | 'hoyoConfirmado' | 'reciben'> | null
}): number[] {
  const { matchResult, jugadores, jugadorId, retiros, ordenHoyos, esTimba, hoyoEnPantalla, scores, fuera, cruce } = input
  // Hoyos de ESTE jugador que no esperan golpes: desde su retiro (Timba), los que marcó con X (skins) y los que ganó
  // porque el rival se los dio (match play, Regla 3.2c: sin score).
  const propios = [
    ...hoyosNoJugadosPorRetiro(retiros?.[jugadorId], ordenHoyos), ...hoyosConX(fuera?.[jugadorId], ordenHoyos),
    ...ordenHoyos.filter(h => ganoElHoyoPorConcesion(jugadores, scores ?? {}, jugadorId, h)),
  ]
  if (cruce?.sinTerminar) return hoyosQueElCruceNoRellena(cruce, jugadorId, ordenHoyos)
  if (esTimba) {
    const seRellena = hoyoEnPantalla == null ? undefined
      : hoyoEnPantallaQueSeRellenaEnLaTimba({ jugadores, scores: scores ?? {}, retiros, ordenHoyos, hoyoEnPantalla, fuera })
    return ordenHoyos.filter(h => h !== seRellena || propios.includes(h))
  }
  const match = hoyosSinTerminarDeJugador(matchResult, jugadores, jugadorId)
  if (propios.length === 0) return match
  return ordenHoyos.filter(h => match.includes(h) || propios.includes(h))
}

/**
 * Cruce de llave sin terminar: los hoyos de `jugadorId` que el cierre NO rellena = todos, salvo el último hoyo en
 * pantalla que confirma, si a este jugador le toca el par ahí (`CierreDelCruce.reciben`: ni el hoyo dado, ni la X, ni
 * el retiro). Fuente única de los dos scorers.
 */
export function hoyosQueElCruceNoRellena(
  cruce: Pick<CierreDelCruce, 'hoyoConfirmado' | 'reciben'>, jugadorId: string, ordenHoyos: readonly number[],
): number[] {
  return ordenHoyos.filter(h => h !== cruce.hoyoConfirmado || !cruce.reciben.includes(jugadorId))
}

/**
 * ¿Es la tarjeta de un cruce de llave cuyo match no terminó? Sin `matchResult` (el motor no pudo armar el match) cuenta
 * como sin terminar: nada asegura un ganador. Un match AS tras el último hoyo SÍ terminó (`calcularMatchPlay` lo da
 * `isFinished` sin ganador): va a desempate, no es «sin terminar». Lo usa `cierreDelCruce` con el match AL CERRAR.
 */
export function cruceDeLlaveSinTerminar(esCruceDeLlave: boolean | null | undefined, matchResult: Pick<MatchResult, 'isFinished'> | null): boolean {
  return esCruceDeLlave === true && matchResult?.isFinished !== true
}

/**
 * ¿La tarjeta de `jugadorId` ya no espera golpes en `hoyo`? Anotada, o el jugador se retiró en ese hoyo o antes (Timba
 * libre). Fuente única del ✓ de la fila de hoyos, del hoyo en que se retoma el scorer, de a quién rellena con par
 * "Siguiente" y de los hoyos que la hoja de Finalizar avisa como no jugados: sin el retiro, los hoyos del
 * retirado quedaban "por anotar" para siempre y el scorer reabría en el hoyo del retiro (QA 17-nov, ronda 8722R3).
 * Skins: un hoyo con X está anotado (`fuera`, los hoyos con X de este jugador).
 */
export function tarjetaAlDiaEnHoyo(
  scores: ScoresDeTarjeta | undefined,
  jugadorId: string,
  hoyo: number,
  retiros: Readonly<Record<string, number>> | null | undefined,
  ordenHoyos: readonly number[],
  fuera?: HoyosFuera,
): boolean {
  return scoreDelHoyo(scores ?? {}, hoyo) !== undefined || estaFueraDelHoyo(fuera, hoyo) || estaRetiradoEn(retiros?.[jugadorId], hoyo, ordenHoyos)
}

/**
 * ¿El hoyo está al día para TODO el grupo de individuales? Cada tarjeta al día (`tarjetaAlDiaEnHoyo`) o, en un match,
 * ganado porque el rival lo dio (sin golpes, Regla 3.2c). Fuente del ✓ de la fila de hoyos y del hoyo en que se retoma
 * el scorer: sin el hoyo dado, el scorer reabría en un hoyo ya decidido.
 */
export function grupoAlDiaEnHoyo(input: {
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  hoyo: number
  retiros?: Readonly<Record<string, number>> | null
  ordenHoyos: readonly number[]
  fuera?: FueraDelGrupo
}): boolean {
  const { jugadores, scores, hoyo, retiros, ordenHoyos, fuera } = input
  return jugadores.every(j => tarjetaAlDiaEnHoyo(scores[j.id], j.id, hoyo, retiros, ordenHoyos, fuera?.[j.id])
    || ganoElHoyoPorConcesion(jugadores, scores, j.id, hoyo))
}

/** Skins: hoyos con X de cada jugador del grupo. */
type FueraDelGrupo = Readonly<Record<string, HoyosFuera | undefined>>

/**
 * «Siguiente»: jugadores a los que se rellena con par el hoyo que se deja. No se rellena quien ya lo anotó (golpes o
 * X) ni quien se retiró en ese hoyo o antes: con par el motor le contaría un hoyo jugado. Los retiros se respetan
 * SIEMPRE que lleguen: el llamador los trae de su única fuente (`useRetirosDelScorer`: Timba/Skins, o el WD de una
 * tarjeta de torneo) y llegan vacíos donde no existen. Mismo predicado que `hoyosQueNoSeRellenan` (el cierre) y que
 * `tarjetasQueFaltanEnElHoyo` (el paso de hoyo): antes este filtraba por formato y el paso no le pasaba la tarjeta de
 * torneo, así que el WD frenaba «Siguiente» en stroke play (Fable D2 v1, P2).
 */
export function jugadoresQueSiguienteRellena(input: {
  formato: string | null | undefined
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  hoyo: number
  retiros?: Readonly<Record<string, number>> | null
  ordenHoyos: readonly number[]
  fuera?: FueraDelGrupo
  /** Hoyo jugado con el match ya decidido (`hoyoFueraDelMatch`): no se juega, «Siguiente» no le pone par a nadie. */
  fueraDelMatch?: boolean
}): string[] {
  if (input.fueraDelMatch) return []
  const retiros = input.retiros ?? undefined
  return input.jugadores
    .filter(j => !tarjetaAlDiaEnHoyo(input.scores[j.id], j.id, input.hoyo, retiros, input.ordenHoyos, input.fuera?.[j.id]))
    // Hoyo dado: el ganador no lleva golpes (Regla 3.2c).
    .filter(j => !ganoElHoyoPorConcesion(input.jugadores, input.scores, j.id, input.hoyo))
    .map(j => j.id)
}

interface HoyoEnPantallaDeLaTimba {
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  retiros?: Readonly<Record<string, number>>
  ordenHoyos: readonly number[]
  hoyoEnPantalla: number
  /** Skins: hoyos con X de cada jugador. La X es un hoyo anotado (sin golpes), no uno sin jugar. */
  fuera?: FueraDelGrupo
}

/** ¿`jugadorId` anotó el hoyo (golpes o X)? */
function anotoElHoyo(input: HoyoEnPantallaDeLaTimba, jugadorId: string, hoyo: number): boolean {
  return scoreDelHoyo(input.scores[jugadorId] ?? {}, hoyo) !== undefined || estaFueraDelHoyo(input.fuera?.[jugadorId], hoyo)
}

/**
 * Timba libre al cerrar: el hoyo en pantalla, si se jugó (algún jugador que no se retiró antes ya tiene score en
 * él) y por eso se rellena con par para quien falte; `undefined` si nadie lo anotó (ej.: jugaron 9 y "Siguiente"
 * dejó el scorer en el 10): entonces cuenta como no jugado, igual que los demás.
 */
export function hoyoEnPantallaQueSeRellenaEnLaTimba(input: HoyoEnPantallaDeLaTimba): number | undefined {
  const { jugadores, retiros, ordenHoyos, hoyoEnPantalla } = input
  if (!ordenHoyos.includes(hoyoEnPantalla)) return undefined
  const alguienLoAnoto = jugadores.some(j =>
    !estaRetiradoEn(retiros?.[j.id], hoyoEnPantalla, ordenHoyos) && anotoElHoyo(input, j.id, hoyoEnPantalla),
  )
  return alguienLoAnoto ? hoyoEnPantalla : undefined
}

/**
 * Timba libre: hoyos que al cerrar quedan "no jugados" para alguien (fuera del hoyo en pantalla cuando se
 * rellena con par): alguno de los que seguían jugando no lo anotó. Los hoyos de un retirado no cuentan (ya no
 * juega). En orden de juego. Es lo que avisa la hoja de Finalizar.
 */
export function hoyosQueQuedanSinJugarEnLaTimba(input: HoyoEnPantallaDeLaTimba): number[] {
  const { jugadores, scores, retiros, ordenHoyos } = input
  const seRellena = hoyoEnPantallaQueSeRellenaEnLaTimba(input)
  return ordenHoyos.filter(h => h !== seRellena && jugadores.some(j =>
    !tarjetaAlDiaEnHoyo(scores[j.id], j.id, h, retiros, ordenHoyos, input.fuera?.[j.id]),
  ))
}

/**
 * Timba libre al cerrar: de `hoyosQueQuedanSinJugarEnLaTimba`, los que NADIE de los que seguían jugando anotó. El motor
 * no los puntúa ("sin_jugar": nadie gana ni pierde); en los demás, quien no anotó pierde contra quien sí. La hoja
 * de Finalizar los avisa distinto (decisión de Juanjo, 17-nov).
 */
export function hoyosQueNadieJugoEnLaTimba(input: HoyoEnPantallaDeLaTimba): number[] {
  const { jugadores, retiros, ordenHoyos } = input
  return hoyosQueQuedanSinJugarEnLaTimba(input).filter(h => !jugadores.some(j =>
    !estaRetiradoEn(retiros?.[j.id], h, ordenHoyos) && anotoElHoyo(input, j.id, h),
  ))
}
