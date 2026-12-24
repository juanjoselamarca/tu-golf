'use client'

import { useState } from 'react'
import { addToast } from '@/hooks/useToast'
import { haptic } from '@/lib/ronda/helpers'
import {
  elCierreFrenaHoyosSinGolpes, hoyoSinJugarDelJugador, primerHoyoQueElCierreRellenaria, tarjetasQueFaltanEnElHoyo, type TarjetaDelPaso,
} from '@/golf/ronda-libre/paso-de-hoyo'
import { isSharedBallFormat } from '@/golf/formats'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { avisoFaltaElHoyo } from '@/components/ronda/finalizar-copy'
import type { CierreDelCruce } from '@/golf/ronda-libre/cierre-del-cruce'
import type { MatchResult } from '@/golf/formats/match-play'
import { hoyoFueraDelMatch } from '@/golf/ronda-libre/match-de-la-ronda'

/** Ancla de la tarjeta (jugador o equipo) en el hoyo: el scorer lleva la vista ahí cuando le faltan los golpes. */
export function anclaDeTarjetaDelHoyo(id: string): string {
  return `tarjeta-del-hoyo-${id}`
}

export const AVISO_FALTAN_GOLPES = 'Elige los golpes de este hoyo'

// El aviso vive con el copy de Finalizar (lo usan los dos scorers); se re-exporta para quien ya lo importaba.
export { avisoFaltaElHoyo }

/**
 * Paso de hoyo del scorer de grupo. El hoyo en pantalla es el mismo en todas las tarjetas (ronda libre, torneo, copa):
 * el número sin anotar muestra el par en gris y «Siguiente» lo confirma (`confirmarHoyoEnPantalla`); aquí no frena
 * nada (inbox de Juanjo 08-dic: la tarjeta de torneo partía vacía y no se parecía al resto de la app).
 *
 * Lo que sí cuida la tarjeta de un torneo es el CIERRE (Finalizar / «Terminar mi equipo», `elCierreFrenaHoyosSinGolpes`):
 * confirma el hoyo en pantalla como «Siguiente», pero no completa con par los hoyos que nadie confirmó (saltados con la
 * fila de hoyos o el swipe). Frena en el PRIMERO (`primerHoyoQueElCierreRellenaria`), lleva el scorer ahí, vibra, avisa
 * y marca la tarjeta que falta hasta que se anota o se cambia de hoyo. Un resultado oficial no lleva golpes que nadie
 * eligió. En un match decidido (3&2) los hoyos que ya no se juegan no frenan.
 * `activo` en falso (tarjeta congelada, ronda cerrada) no frena. Moverse entre hoyos (swipe, fila de hoyos) es libre.
 */
export function usePasoDeHoyo({ esTarjetaDeTorneo, activo, currentHole, setCurrentHole, formato, equipos, noConfirmanElHoyo, sinParAutomatico, jugadores, scores, retiros, ordenHoyos, fuera, matchResult, cruce }: {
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
  /** Tarjeta de un cruce de llave (`cierreDelCruce`): sin terminar, el cierre frena solo en un hoyo saltado. */
  cruce?: CierreDelCruce | null
}) {
  const cierreFrena = elCierreFrenaHoyosSinGolpes({ esTarjetaDeTorneo, formato })
  const tarjeta = (noConfirman: ReadonlyArray<{ id: string }> | undefined): TarjetaDelPaso => ({
    formato, ordenHoyos, equipos, noConfirman: new Set((noConfirman ?? []).map(e => e.id)), jugadores, scores, matchResult, retiros, fuera,
    hoyoEnPantalla: currentHole, cruce,
  })
  const faltanEn = (hoyo: number): string[] => tarjetasQueFaltanEnElHoyo({ ...tarjeta(noConfirmanElHoyo), hoyo })
  const [frenadoEnHoyo, setFrenadoEnHoyo] = useState<number | null>(null)

  const frenaAlCerrar = (): boolean => {
    if (!cierreFrena || !activo) return false
    const falta = primerHoyoQueElCierreRellenaria(tarjeta(sinParAutomatico ?? noConfirmanElHoyo))
    if (falta == null) return false
    setFrenadoEnHoyo(falta.hoyo)
    haptic([30, 60, 30])
    setCurrentHole(falta.hoyo)
    addToast({ type: 'error', title: avisoFaltaElHoyo(falta.hoyo), duration: 5000 })
    requestAnimationFrame(() => document.getElementById(anclaDeTarjetaDelHoyo(falta.faltan[0]))?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    return true
  }

  // Derivado en cada render: la marca se va sola apenas la tarjeta tiene golpes o se cambia de hoyo.
  const marcadas = frenadoEnHoyo === currentHole && cierreFrena ? new Set(faltanEn(currentHole)) : null

  return {
    /** Finalizar / «Terminar mi equipo»: true = frenó y llevó al primer hoyo que nadie confirmó (no cerrar). */
    frenaAlCerrar,
    /** ¿Marcar esta tarjeta como «faltan los golpes»? Solo en el hoyo al que llevó un cierre frenado. */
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
      || (cierreFrena && hoyoSinJugarDelJugador(tarjeta(noConfirmanElHoyo), id, currentHole))
    ),
  }
}
