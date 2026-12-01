'use client'

import { useState } from 'react'
import { addToast } from '@/hooks/useToast'
import { haptic } from '@/lib/ronda/helpers'
import { equiposSinGolpesEnElHoyo, pasoDeHoyoSinValorPorDefecto, primerHoyoQueElCierreRellenaria } from '@/golf/ronda-libre/paso-de-hoyo'
import { jugadoresQueSiguienteRellena } from '@/golf/ronda-libre/hoyos-sin-rellenar'
import { isSharedBallFormat } from '@/golf/formats'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import type { MatchResult } from '@/golf/formats/match-play'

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
 * Las tarjetas que faltan son las MISMAS que «Siguiente» rellenaría con par: `equiposSinGolpesEnElHoyo` en bola
 * compartida (scramble, foursome: la pareja del Padre-Hijo) y `jugadoresQueSiguienteRellena` en las individuales (el
 * match del Ryder).
 * Al cerrar (Finalizar / «Terminar mi equipo») la tarjeta de torneo tampoco se completa con par: frena en el PRIMER hoyo
 * que el cierre rellenaría (`primerHoyoQueElCierreRellenaria`) y lleva el scorer ahí (un resultado oficial no lleva
 * golpes que nadie eligió).
 * `activo` en falso (tarjeta congelada, ronda cerrada) no frena. Moverse entre hoyos (swipe, fila de hoyos) es libre.
 */
export function usePasoDeHoyo({ esTarjetaDeTorneo, activo, currentHole, setCurrentHole, formato, equipos, noConfirmanElHoyo, jugadores, scores, retiros, ordenHoyos, fuera, matchResult }: {
  esTarjetaDeTorneo: boolean
  activo: boolean
  currentHole: number
  setCurrentHole: (hoyo: number) => void
  formato: string | null | undefined
  equipos: readonly EquipoDelScorer[]
  /** Un celular por equipo: los que este celular no confirma (los mismos que excluye `confirmarHoyo`). */
  noConfirmanElHoyo: ReadonlyArray<{ id: string }> | undefined
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, Record<number, number> | undefined>>
  retiros?: Readonly<Record<string, number>> | null
  ordenHoyos: readonly number[]
  fuera?: Readonly<Record<string, HoyosFuera | undefined>>
  /** Match play: los hoyos posteriores a decidirse el match no esperan golpes (los mismos que el cierre no rellena). */
  matchResult: MatchResult | null
}) {
  const sinValorPorDefecto = pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo, formato })
  const faltanEn = (hoyo: number): string[] => isSharedBallFormat(formato)
    ? equiposSinGolpesEnElHoyo(equipos, hoyo, new Set((noConfirmanElHoyo ?? []).map(e => e.id))).map(e => e.id)
    : jugadoresQueSiguienteRellena({ formato, jugadores, scores, hoyo, retiros, ordenHoyos, fuera })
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
    const falta = primerHoyoQueElCierreRellenaria({
      formato, ordenHoyos, equipos, noConfirman: new Set((noConfirmanElHoyo ?? []).map(e => e.id)), jugadores, scores,
      matchResult, retiros, fuera, hoyoEnPantalla: currentHole,
    })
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
  }
}
