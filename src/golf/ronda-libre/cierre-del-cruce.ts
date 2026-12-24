// src/golf/ronda-libre/cierre-del-cruce.ts
//
// Cómo se cierra la tarjeta de un cruce de una llave de match play (`tarjetaEsCruceDeLlave`). FUENTE ÚNICA de los dos
// scorers (grupo e individual), del cierre, de su hoja y de su freno:
//
// - El último hoyo en pantalla, con todos los anteriores al día, se confirma igual que «Siguiente» (el par gris que el
//   anotador está viendo) ANTES de decidir si el match terminó: un 1UP al 17 con los dos en par en el 18 es un match
//   jugado entero, no uno «sin terminar» (Fable v1 P1-2).
// - Con el match sin terminar (`cruceDeLlaveSinTerminar` sobre el match AL CERRAR) no se rellena nada con par: un par
//   inventado puede darle un ganador a un match abandonado y la reconciliación lo avanzaría solo. Lo decide el comité.
// - Hoyo saltado vs match dejado (decisión CTO 24-dic, Fable v1 P1-3): si a una tarjeta le falta un hoyo y hay golpes
//   en un hoyo POSTERIOR, es un hoyo saltado y el cierre frena y lleva a él; si todo lo que falta es posterior al último
//   hoyo anotado, el match se dejó: no frena y la hoja pregunta «¿Cerrar el match sin terminar?» (Regla 5.7a: con
//   lluvia u oscuridad no se cierra, se retoma).

import type { MatchResult } from '@/golf/formats/match-play'
import { estaFueraDelHoyo, type HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { cruceDeLlaveSinTerminar, grupoAlDiaEnHoyo, jugadoresQueSiguienteRellena } from './hoyos-sin-rellenar'
import { scoreDelHoyo, type ScoresDeTarjeta } from './tarjeta-historica'

/** Lo que el scorer sabe de las tarjetas del cruce. */
export interface TarjetasDelCruce {
  ordenHoyos: readonly number[]
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  retiros?: Readonly<Record<string, number>> | null
  fuera?: Readonly<Record<string, HoyosFuera | undefined>>
}

/** Cómo queda el cruce al cerrar. `null` donde se usa = la tarjeta no es la de un cruce. */
export interface CierreDelCruce {
  /** El hoyo en pantalla que el cierre confirma con el par gris (`hoyoQueElCierreDelCruceConfirma`); si no, undefined. */
  hoyoConfirmado: number | undefined
  /** A quiénes el cierre les pone el par en `hoyoConfirmado` (los que «Siguiente» rellenaría). Vacío sin hoyo. */
  reciben: string[]
  /** El match con ese hoyo confirmado: el que decide si terminó. */
  matchAlCerrar: MatchResult | null
  /** El match no terminó ni con el hoyo confirmado: no se rellena nada y lo decide el comité. */
  sinTerminar: boolean
  /** Último hoyo, en orden de juego, que todo el grupo tiene al día: «Quedó en el hoyo N». null = ninguno. */
  quedoEnElHoyo: number | null
}

/**
 * El hoyo en pantalla que el cierre del cruce confirma como «Siguiente»: solo el ÚLTIMO hoyo de la ronda y solo si todos
 * los anteriores están al día para todo el grupo (`grupoAlDiaEnHoyo`). En otro hoyo, confirmar un par inventaría un hoyo
 * de un match que se dejó (y podría decidirlo: 6UP con 7 por jugar, un par en el 12 lo cierra 6&6).
 */
export function hoyoQueElCierreDelCruceConfirma(t: TarjetasDelCruce & { hoyoEnPantalla: number | null | undefined }): number | undefined {
  const ultimo = t.ordenHoyos[t.ordenHoyos.length - 1]
  if (ultimo == null || t.hoyoEnPantalla !== ultimo) return undefined
  const anteriores = t.ordenHoyos.slice(0, -1)
  return anteriores.every(hoyo => grupoAlDiaEnHoyo({ ...t, hoyo })) ? ultimo : undefined
}

/**
 * El cierre del cruce: confirma el hoyo en pantalla (`hoyoQueElCierreDelCruceConfirma`) en las tarjetas que este celular
 * anota (`confirman`; sin él, todas) con el par, a quien «Siguiente» se lo pondría (`jugadoresQueSiguienteRellena`), y
 * arma el match con eso (`calcularMatch`, el motor). Sin hoyo que confirmar, el match es el de la pantalla.
 */
export function cierreDelCruce(t: TarjetasDelCruce & {
  formato: string | null | undefined
  hoyoEnPantalla: number | null | undefined
  parMap: Readonly<Record<number, number>>
  matchResult: MatchResult | null
  calcularMatch: (scores: Record<string, ScoresDeTarjeta | undefined>) => MatchResult | null
  confirman?: readonly string[]
}): CierreDelCruce {
  const hoyo = hoyoQueElCierreDelCruceConfirma(t)
  let matchAlCerrar = t.matchResult
  let scores: Readonly<Record<string, ScoresDeTarjeta | undefined>> = t.scores
  let reciben: string[] = []
  if (hoyo != null) {
    reciben = jugadoresQueSiguienteRellena({ formato: t.formato, jugadores: t.jugadores, scores: t.scores, hoyo, retiros: t.retiros, ordenHoyos: t.ordenHoyos, fuera: t.fuera })
      .filter(id => !t.confirman || t.confirman.includes(id))
    if (reciben.length > 0) {
      const par = t.parMap[hoyo] ?? 4
      const conPar: Record<string, ScoresDeTarjeta | undefined> = { ...t.scores }
      for (const id of reciben) conPar[id] = { ...(t.scores[id] ?? {}), [hoyo]: par }
      scores = conPar
      matchAlCerrar = t.calcularMatch(conPar)
    }
  }
  return {
    hoyoConfirmado: hoyo, reciben, matchAlCerrar, sinTerminar: cruceDeLlaveSinTerminar(true, matchAlCerrar),
    quedoEnElHoyo: hoyoEnQueQuedo({ ...t, scores }),
  }
}

/**
 * El match que la hoja de Finalizar muestra: en un cruce, el del cierre (`matchAlCerrar`, con el par gris del último hoyo
 * confirmado), no el de la pantalla. Un 1UP al 17 con el par gris en el 18 dice «Ana gana 1UP» (Fable v2 P2-3).
 */
export function matchQueMuestraLaHoja(cruce: CierreDelCruce | null | undefined, matchEnPantalla: MatchResult | null): MatchResult | null {
  return cruce ? cruce.matchAlCerrar : matchEnPantalla
}

/** Último hoyo del tramo inicial que todo el grupo tiene al día, en orden de juego. */
function hoyoEnQueQuedo(t: TarjetasDelCruce): number | null {
  let quedo: number | null = null
  for (const hoyo of t.ordenHoyos) {
    if (!grupoAlDiaEnHoyo({ ...t, hoyo })) break
    quedo = hoyo
  }
  return quedo
}

/**
 * Hoyo saltado vs match dejado: el PRIMER hoyo, en orden de juego, al que le faltan tarjetas (`faltanEn`) y que tiene
 * golpes (o X) de alguien en un hoyo posterior. Ese es un hoyo saltado: el cierre frena y lleva a él. `null` = todo lo
 * que falta es posterior al último hoyo anotado: el match se dejó y no se frena (la hoja lo dice). Incluye el hoyo en
 * pantalla: en un cruce sin terminar no se confirma con par (salvo el último, que nunca tiene hoyos posteriores).
 */
export function hoyoSaltadoDelCruce(t: TarjetasDelCruce & { faltanEn: (hoyo: number) => readonly string[] }): { hoyo: number; faltan: string[] } | null {
  const anotado = (hoyo: number) => t.jugadores.some(j =>
    scoreDelHoyo(t.scores[j.id] ?? {}, hoyo) !== undefined || estaFueraDelHoyo(t.fuera?.[j.id], hoyo))
  let ultimo = -1
  t.ordenHoyos.forEach((hoyo, i) => { if (anotado(hoyo)) ultimo = i })
  for (let i = 0; i < ultimo; i++) {
    const hoyo = t.ordenHoyos[i]
    const faltan = t.faltanEn(hoyo)
    if (faltan.length > 0) return { hoyo, faltan: [...faltan] }
  }
  return null
}

/** Qué hace el cierre de UNA tarjeta (scorer individual) de un cruce que, al tocar Finalizar, está sin terminar. */
export type PasoDelCruceSinTerminar =
  /** Falta un hoyo propio: frena y lleva a él (hoyo saltado, o el último tocado desde otro hoyo). */
  | { paso: 'ir_al_hoyo'; hoyo: number }
  /** Último hoyo al día salvo el del rival: se guarda el propio (con el par gris si `ponerPar`) y cierra el que anota último. */
  | { paso: 'guardar_mi_hoyo'; hoyo: number; ponerPar: boolean; faltan: string[] }
  /** El match se dejó: no se cierra desde este teléfono. */
  | { paso: 'lo_cierra_el_organizador' }
  /** La ronda ya está cerrada: sigue al historial sin inventar hoyos. */
  | { paso: 'seguir' }

/**
 * La decisión del scorer individual ante un cruce sin terminar (`cruce.sinTerminar`), en este orden:
 * 1. Hoyo propio saltado (golpes después): ir a él.
 * 2. Ronda ya cerrada: seguir.
 * 3. En el último hoyo con todo lo anterior al día (`cruce.hoyoConfirmado`) y faltándole a otro: guardar el propio
 *    como «Siguiente» (Fable v3 P1); el cierre queda para el que anota último.
 * 4. Tocado desde otro hoyo con todo al día hasta el último (el que se confirmaría estando en él): el match no se dejó,
 *    falta el último hoyo; ir a él, como «Siguiente» lo llevaría (Fable v4 P2-d). Si el propio ya está anotado y falta
 *    el del rival, se guarda la tarjeta tal cual (sin par) como en el 3 (seguimiento v1 P2).
 * 5. Si no, el match se dejó: lo cierra el organizador (Fable v2 P1-A).
 */
export function pasoDelCruceSinTerminar(t: TarjetasDelCruce & {
  formato: string | null | undefined
  cruce: CierreDelCruce
  propio: string
  hoyoEnPantalla: number | null | undefined
  parMap: Readonly<Record<number, number>>
  yaFinalizada: boolean
}): PasoDelCruceSinTerminar {
  const siguienteRellena = (hoyo: number, scores = t.scores) =>
    jugadoresQueSiguienteRellena({ formato: t.formato, jugadores: t.jugadores, scores, hoyo, retiros: t.retiros, ordenHoyos: t.ordenHoyos, fuera: t.fuera })
  const saltado = hoyoSaltadoDelCruce({ ...t, faltanEn: hoyo => siguienteRellena(hoyo).filter(id => id === t.propio) })
  if (saltado) return { paso: 'ir_al_hoyo', hoyo: saltado.hoyo }
  if (t.yaFinalizada) return { paso: 'seguir' }
  const hoyo = t.cruce.hoyoConfirmado
  if (hoyo != null) {
    const ponerPar = t.cruce.reciben.includes(t.propio)
    const conMiHoyo = ponerPar ? { ...t.scores, [t.propio]: { ...(t.scores[t.propio] ?? {}), [hoyo]: t.parMap[hoyo] ?? 4 } } : t.scores
    const faltan = siguienteRellena(hoyo, conMiHoyo).filter(id => id !== t.propio)
    if (faltan.length > 0) return { paso: 'guardar_mi_hoyo', hoyo, ponerPar, faltan }
  }
  const ultimo = t.ordenHoyos[t.ordenHoyos.length - 1]
  if (ultimo != null && t.hoyoEnPantalla !== ultimo && hoyoQueElCierreDelCruceConfirma({ ...t, hoyoEnPantalla: ultimo }) === ultimo) {
    const enElUltimo = siguienteRellena(ultimo)
    if (enElUltimo.includes(t.propio)) return { paso: 'ir_al_hoyo', hoyo: ultimo }
    // El propio ya está: no hay nada que anotar en él. Lo que falta es del rival (seguimiento v1 P2).
    const faltan = enElUltimo.filter(id => id !== t.propio)
    if (faltan.length > 0) return { paso: 'guardar_mi_hoyo', hoyo: ultimo, ponerPar: false, faltan }
  }
  return { paso: 'lo_cierra_el_organizador' }
}
