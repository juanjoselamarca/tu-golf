'use client'

import { useMemo } from 'react'
import type { MatchResult } from '@/golf/formats/match-play'
import type { HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { cierreDelCruce, type CierreDelCruce } from '@/golf/ronda-libre/cierre-del-cruce'
import { matchDeLaRonda } from '@/golf/ronda-libre/match-de-la-ronda'
import type { HoleData, RondaLibre } from '@/types/ronda'

/**
 * Cómo queda al cerrar la tarjeta de un cruce de llave (`cierreDelCruce`), con el mismo motor que el match en pantalla
 * (`useMatchPlayState` → `matchDeLaRonda`). `null` = no es un cruce (o no se sabe todavía: quien cierra lo resuelve).
 * Lo leen la hoja de Finalizar, el freno y el cierre: lo que la hoja dice es lo que el cierre hace.
 */
export function useCierreDelCruce(input: {
  esCruceDeLlave: boolean
  ronda: RondaLibre | null
  scores: Record<string, Record<number, number>>
  holeDataMap: Record<number, HoleData>
  playerHcp: Record<string, number>
  parMap: Record<number, number>
  ordenHoyos: readonly number[]
  hoyoEnPantalla: number
  matchResult: MatchResult | null
  retiros?: Readonly<Record<string, number>> | null
  fuera?: Readonly<Record<string, HoyosFuera | undefined>>
  /** Las tarjetas que este celular anota (scorer individual: la propia). Sin él, todas. */
  confirman?: readonly string[]
}): CierreDelCruce | null {
  const { esCruceDeLlave, ronda, scores, holeDataMap, playerHcp, parMap, ordenHoyos, hoyoEnPantalla, matchResult, retiros, fuera, confirman } = input
  const confirmanClave = confirman?.join('|')
  return useMemo(() => {
    if (!esCruceDeLlave || !ronda) return null
    const hoyos = Object.entries(holeDataMap).map(([num, data]) => ({ numero: Number(num), par: data.par, stroke_index: data.stroke_index }))
    return cierreDelCruce({
      formato: ronda.formato_juego, ordenHoyos, jugadores: ronda.ronda_libre_jugadores, scores, retiros, fuera, hoyoEnPantalla, parMap, matchResult,
      confirman: confirmanClave == null ? undefined : confirmanClave.split('|'),
      calcularMatch: s => matchDeLaRonda({ ronda, scoresPorJugador: s as Record<string, Record<number, number>>, hoyos, courseHcpPorJugador: playerHcp }),
    })
  }, [esCruceDeLlave, ronda, scores, holeDataMap, playerHcp, parMap, ordenHoyos, hoyoEnPantalla, matchResult, retiros, fuera, confirmanClave])
}
