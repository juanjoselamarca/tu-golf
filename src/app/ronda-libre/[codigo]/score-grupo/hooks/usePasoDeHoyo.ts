'use client'

import { useState } from 'react'
import { addToast } from '@/hooks/useToast'
import { haptic } from '@/lib/ronda/helpers'
import {
  hoyoSinJugarDelJugador, pasoDeHoyoSinValorPorDefecto, primerHoyoQueElCierreRellenaria, tarjetasQueFaltanEnElHoyo, type TarjetaDelPaso,
} from '@/golf/ronda-libre/paso-de-hoyo'
import { isSharedBallFormat } from '@/golf/formats'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import type { MatchResult } from '@/golf/formats/match-play'
import { hoyoFueraDelMatch } from '@/golf/ronda-libre/match-de-la-ronda'

/** Ancla de la tarjeta (jugador o equipo) en el hoyo: el scorer lleva la vista ahí cuando le faltan los golpes. */
export function anclaDeTarjetaDelHoyo(id: string): string {
  return `tarjeta-del-hoyo-${id}`
}

export const AVISO_FALTAN_GOLPES = 'Elige los golpes de este hoyo'

/** Cierre frenado de una tarjeta de torneo: el hoyo al que lleva el scorer. */
export function avisoFaltaElHoyo(hoyo: number): string {
  return `Falta anotar el hoyo ${hoyo}`
}

/**
 * Paso de hoyo del scorer de grupo (LB-16). En la tarjeta de un torneo el número del hoyo arranca vacío y «Siguiente»
 * (y el cierre, que confirma el hoyo en pantalla igual que «Siguiente») FRENA si alguna tarjeta que este celular
 * confirma no tiene golpes: vibra, avisa y lleva la vista a la primera; esa tarjeta queda marcada hasta que se anota.
 * En ronda libre no frena nunca: «Siguiente» sigue guardando el par gris de siempre (`pasoDeHoyoSinValorPorDefecto`).
 *
 * Las tarjetas que faltan son las MISMAS que el par automático rellenaría (`tarjetasQueFaltanEnElHoyo`, una sola regla
 * para «Siguiente», la marca y el cierre): en un match decidido (3&2) los hoyos que ya no se juegan no frenan.
 * Al cerrar (Finalizar / «Terminar mi equipo») la tarjeta de torneo tampoco se completa con par: frena en el PRIMER hoyo
 * que el cierre rellenaría (`primerHoyoQueElCierreRellenaria`) y lleva el scorer ahí (un resultado oficial no lleva
 * golpes que nadie eligió).
 * `activo` en falso (tarjeta congelada, ronda cerrada) no frena. Moverse entre hoyos (swipe, fila de hoyos) es libre.
 */
export function usePasoDeHoyo({ esTarjetaDeTorneo, activo, currentHole, setCurrentHole, formato, equipos, noConfirmanElHoyo, sinParAutomatico, jugadores, scores, retiros, ordenHoyos, fuera, matchResult }: {
  esTarjetaDeTorneo: boolean
  activo: boolean
  currentHole: number
  setCurrentHole: (hoyo: number) => void
  formato: string | null | undefined
  equipos: readonly EquipoDelScorer[]
  /** Un celular por equipo: los que este celular no confirma (los mismos que excluye `confirmarHoyo`). */
  noConfirmanElHoyo: ReadonlyArray<{ id: string }> | undefined
  /** Los que el CIERRE no rellena (`completarEquiposConPar`): con ellos se miran los hoyos de atrás al cerrar. */
  sinParAutomatico?: ReadonlyArray<{ id: string }>
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, Record<number, number> | undefined>>
  retiros?: Readonly<Record<string, number>> | null
  ordenHoyos: readonly number[]
  fuera?: Readonly<Record<string, HoyosFuera | undefined>>
  /** Match play: los hoyos posteriores a decidirse el match no esperan golpes (los mismos que el cierre no rellena). */
  matchResult: MatchResult | null
}) {
  const sinValorPorDefecto = pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo, formato })
  const tarjeta = (noConfirman: ReadonlyArray<{ id: string }> | undefined): TarjetaDelPaso => ({
    formato, ordenHoyos, equipos, noConfirman: new Set((noConfirman ?? []).map(e => e.id)), jugadores, scores, matchResult, retiros, fuera,
    hoyoEnPantalla: currentHole,
  })
  const faltanEn = (hoyo: number): string[] => tarjetasQueFaltanEnElHoyo({ ...tarjeta(noConfirmanElHoyo), hoyo })
  const [frenadoEnHoyo, setFrenadoEnHoyo] = useState<number | null>(null)

  const frenar = (hoyo: number, faltan: readonly string[]): true => {
    setFrenadoEnHoyo(hoyo)
    haptic([30, 60, 30])
    if (hoyo !== currentHole) setCurrentHole(hoyo)
    addToast({ type: 'error', title: hoyo === currentHole ? AVISO_FALTAN_GOLPES : avisoFaltaElHoyo(hoyo), duration: 5000 })
    requestAnimationFrame(() => document.getElementById(anclaDeTarjetaDelHoyo(faltan[0]))?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    return true
  }

  const frenaEnPantalla = (): boolean => {
    if (!sinValorPorDefecto || !activo) return false
    const faltan = faltanEn(currentHole)
    return faltan.length > 0 && frenar(currentHole, faltan)
  }

  const frenaAlCerrar = (): boolean => {
    if (!sinValorPorDefecto || !activo) return false
    const enPantalla = faltanEn(currentHole)
    if (enPantalla.length > 0) return frenar(currentHole, enPantalla)
    const falta = primerHoyoQueElCierreRellenaria(tarjeta(sinParAutomatico ?? noConfirmanElHoyo))
    return falta != null && frenar(falta.hoyo, falta.faltan)
  }

  // Derivado en cada render: la marca se va sola apenas la tarjeta tiene golpes o se cambia de hoyo.
  const marcadas = frenadoEnHoyo === currentHole && sinValorPorDefecto ? new Set(faltanEn(currentHole)) : null

  return {
    /** El número sin anotar se ve vacío (—) y no en gris con el par. */
    sinValorPorDefecto,
    /** Siguiente: true = frenó (no avanzar). */
    frenaEnPantalla,
    /** Finalizar / «Terminar mi equipo»: true = frenó y llevó al primer hoyo que falta (no cerrar). */
    frenaAlCerrar,
    /** ¿Marcar esta tarjeta como «faltan los golpes»? Solo tras un intento frenado en el hoyo en pantalla. */
    faltaGolpe: (id: string): boolean => marcadas?.has(id) ?? false,
    /**
     * ¿El hoyo en pantalla ya no se juega para este jugador? «No se juega» con − / + deshabilitados: un toque daría
     * golpes a un hoyo que no los lleva. Dos fuentes:
     *  - el match play de la tarjeta ya se decidió antes de este hoyo (`hoyoFueraDelMatch`: el 7, 8 y 9 de un 4&3), en
     *    torneo y en ronda libre (revisión Fable 02-dic: en ronda libre se podía anotar un 5 en el 7 de un 4&3);
     *  - tarjeta de torneo: el motor del formato dice que el jugador no juega el hoyo (`hoyoSinJugarDelJugador`).
     * Nunca en bola compartida (la tarjeta es del equipo).
     */
    noSeJuega: (id: string): boolean => !isSharedBallFormat(formato) && (
      hoyoFueraDelMatch(matchResult, currentHole)
      || (sinValorPorDefecto && hoyoSinJugarDelJugador(tarjeta(noConfirmanElHoyo), id, currentHole))
    ),
  }
}
