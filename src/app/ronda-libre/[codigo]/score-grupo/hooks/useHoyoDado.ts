'use client'

import { haptic } from '@/lib/ronda/helpers'
import { saveGroupScores } from '@/lib/ronda/score-storage'
import { darElHoyo, estadoDelHoyoDado, type EstadoHoyoDado } from '@/golf/ronda-libre/hoyo-dado'
import type { MatchResult } from '@/golf/formats/match-play'

type Scores = Record<string, Record<number, number>>

/**
 * «Gana el hoyo» (hoyo dado, Regla 3.2b) en el scorer de grupo de un match de 2 (`darElHoyo`: el que pierde queda con
 * CONCEDE, igual que el scorer individual). Solo con el match en juego en el hoyo en pantalla: decidido el match (3&2)
 * los hoyos que siguen no se juegan y no hay chip. Guarda como un golpe: copia local al tiro y envío en segundo plano.
 * Con la tarjeta congelada (finalizando, cambiando quién anota) no cambia nada.
 */
export function useHoyoDado({ codigo, matchResult, currentHole, jugadores, scoresRef, setScores, setHasUnsaved, enviar, congelada, marcarInteraccion }: {
  codigo: string
  matchResult: MatchResult | null
  currentHole: number
  jugadores: ReadonlyArray<{ id: string }>
  /** Los golpes al día (`useEstadoConRef`: el setter la escribe en el acto): dos toques seguidos no se pisan. */
  scoresRef: { readonly current: Scores }
  setScores: (s: Scores) => void
  setHasUnsaved: (v: boolean) => void
  enviar: (s: Scores) => Promise<unknown>
  congelada: boolean
  marcarInteraccion: () => void
}): ((jugadorId: string) => { estado: EstadoHoyoDado; onTocar: () => void } | undefined) {
  const hoyo = matchResult?.holes.find(h => h.numero === currentHole)
  if (!hoyo || hoyo.afterMatchEnd) return () => undefined
  const scores = scoresRef.current
  return (jugadorId: string) => ({
    estado: estadoDelHoyoDado(jugadores, scores, currentHole, jugadorId),
    onTocar: () => {
      if (congelada) return
      marcarInteraccion()
      haptic([20, 40, 20])
      const next = darElHoyo(jugadores, scoresRef.current, currentHole, jugadorId)
      setScores(next)
      setHasUnsaved(true)
      saveGroupScores(codigo, next)
      void enviar(next)
    },
  })
}
