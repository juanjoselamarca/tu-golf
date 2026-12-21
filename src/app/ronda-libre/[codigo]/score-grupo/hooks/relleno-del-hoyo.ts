import type { MatchResult } from '@/golf/formats/match-play'
import { jugadoresQueSiguienteRellena } from '@/golf/ronda-libre/hoyos-sin-rellenar'
import { hoyoFueraDelMatch } from '@/golf/ronda-libre/match-de-la-ronda'

type GolpesDelGrupo = Record<string, Record<number, number>>

/**
 * Golpes del grupo tras confirmar el hoyo en pantalla (individuales): par a cada jugador que falte según
 * `jugadoresQueSiguienteRellena` (fuente única: retiros, X del skins, hoyo dado, hoyo jugado con el match decidido).
 * Siempre devuelve un objeto nuevo, aunque no haya a quién rellenar (el motor guarda igual).
 */
export function golpesAlConfirmarElHoyo(input: {
  formato: string | null | undefined
  jugadores: ReadonlyArray<{ id: string }>
  scores: GolpesDelGrupo
  hoyo: number
  par: number
  retiros?: Readonly<Record<string, number>> | null
  ordenHoyos: readonly number[]
  fuera?: Parameters<typeof jugadoresQueSiguienteRellena>[0]['fuera']
  matchResult: MatchResult | null
}): GolpesDelGrupo {
  const { formato, jugadores, scores, hoyo, par, retiros, ordenHoyos, fuera, matchResult } = input
  const updated = { ...scores }
  const aRellenar = jugadoresQueSiguienteRellena({
    formato, jugadores, scores: updated, hoyo, retiros, ordenHoyos, fuera,
    fueraDelMatch: hoyoFueraDelMatch(matchResult, hoyo),
  })
  for (const id of aRellenar) updated[id] = { ...(updated[id] ?? {}), [hoyo]: par }
  return updated
}
