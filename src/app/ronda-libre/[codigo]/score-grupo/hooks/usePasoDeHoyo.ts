'use client'

import { useState } from 'react'
import { addToast } from '@/hooks/useToast'
import { haptic } from '@/lib/ronda/helpers'
import { equiposSinGolpesEnElHoyo, pasoDeHoyoSinValorPorDefecto } from '@/golf/ronda-libre/paso-de-hoyo'
import { jugadoresQueSiguienteRellena } from '@/golf/ronda-libre/hoyos-sin-rellenar'
import { isSharedBallFormat } from '@/golf/formats'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'

/** Ancla de la tarjeta (jugador o equipo) en el hoyo: el scorer lleva la vista ahí cuando le faltan los golpes. */
export function anclaDeTarjetaDelHoyo(id: string): string {
  return `tarjeta-del-hoyo-${id}`
}

export const AVISO_FALTAN_GOLPES = 'Elige los golpes de este hoyo'

/**
 * Paso de hoyo del scorer de grupo (LB-16). En la tarjeta de un torneo el número del hoyo arranca vacío y «Siguiente»
 * (y el cierre, que confirma el hoyo en pantalla igual que «Siguiente») FRENA si alguna tarjeta que este celular
 * confirma no tiene golpes: vibra, avisa y lleva la vista a la primera; esa tarjeta queda marcada hasta que se anota.
 * En ronda libre no frena nunca: «Siguiente» sigue guardando el par gris de siempre (`pasoDeHoyoSinValorPorDefecto`).
 *
 * Las tarjetas que faltan son las MISMAS que «Siguiente» rellenaría con par: `equiposSinGolpesEnElHoyo` en bola
 * compartida (scramble, foursome: la pareja del Padre-Hijo) y `jugadoresQueSiguienteRellena` en las individuales (el
 * match del Ryder).
 * `activo` en falso (tarjeta congelada, ronda cerrada) no frena. Moverse entre hoyos (swipe, fila de hoyos) es libre.
 */
export function usePasoDeHoyo({ esTarjetaDeTorneo, activo, currentHole, formato, equipos, noConfirmanElHoyo, jugadores, scores, retiros, ordenHoyos, fuera }: {
  esTarjetaDeTorneo: boolean
  activo: boolean
  currentHole: number
  formato: string | null | undefined
  equipos: readonly EquipoDelScorer[]
  /** Un celular por equipo: los que este celular no confirma (los mismos que excluye `confirmarHoyo`). */
  noConfirmanElHoyo: ReadonlyArray<{ id: string }> | undefined
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, Record<number, number> | undefined>>
  retiros?: Readonly<Record<string, number>> | null
  ordenHoyos: readonly number[]
  fuera?: Readonly<Record<string, HoyosFuera | undefined>>
}) {
  const sinValorPorDefecto = pasoDeHoyoSinValorPorDefecto({ esTarjetaDeTorneo, formato })
  const faltanEn = (hoyo: number): string[] => isSharedBallFormat(formato)
    ? equiposSinGolpesEnElHoyo(equipos, hoyo, new Set((noConfirmanElHoyo ?? []).map(e => e.id))).map(e => e.id)
    : jugadoresQueSiguienteRellena({ formato, jugadores, scores, hoyo, retiros, ordenHoyos, fuera })
  const [frenadoEnHoyo, setFrenadoEnHoyo] = useState<number | null>(null)

  const frenaEnPantalla = (): boolean => {
    if (!sinValorPorDefecto || !activo) return false
    const faltan = faltanEn(currentHole)
    if (faltan.length === 0) return false
    setFrenadoEnHoyo(currentHole)
    haptic([30, 60, 30])
    addToast({ type: 'error', title: AVISO_FALTAN_GOLPES, duration: 5000 })
    requestAnimationFrame(() => document.getElementById(anclaDeTarjetaDelHoyo(faltan[0]))?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    return true
  }

  // Derivado en cada render: la marca se va sola apenas la tarjeta tiene golpes o se cambia de hoyo.
  const marcadas = frenadoEnHoyo === currentHole && sinValorPorDefecto ? new Set(faltanEn(currentHole)) : null

  return {
    /** El número sin anotar se ve vacío (—) y no en gris con el par. */
    sinValorPorDefecto,
    /** Siguiente / cierre: true = frenó (no avanzar ni cerrar). */
    frenaEnPantalla,
    /** ¿Marcar esta tarjeta como «faltan los golpes»? Solo tras un intento frenado en el hoyo en pantalla. */
    faltaGolpe: (id: string): boolean => marcadas?.has(id) ?? false,
  }
}
