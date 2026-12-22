'use client'

import { haptic } from '@/lib/ronda/helpers'
import { guardarPreviosDelHoyoDado, leerPreviosDelHoyoDado, marcarPendientes, saveGroupScores } from '@/lib/ronda/score-storage'
import { darElHoyo, estadoDelHoyoDado, golpesQueReemplaza, type EstadoHoyoDado } from '@/golf/ronda-libre/hoyo-dado'
import { scoreDelHoyo } from '@/golf/ronda-libre/tarjeta-historica'
import { CONCEDE, type MatchResult } from '@/golf/formats/match-play'
import { useAntiToque } from './useAntiToque'

type Scores = Record<string, Record<number, number>>

/** Lo que la tarjeta de un jugador necesita para pintar y tocar «Gana el hoyo». */
export interface HoyoDadoDeJugador {
  estado: EstadoHoyoDado
  /** 1er toque sobre golpes ya anotados del rival: falta el 2º (anti-toque, 2 s). */
  porConfirmar: boolean
  /** El chip del RIVAL espera su 2º toque: los golpes de este jugador son los que se reemplazarían (se resaltan). */
  golpesPorReemplazar: boolean
  onTocar: () => void
}

/** Clave del anti-toque del chip: no se cruza con la de los golpes del mismo jugador. */
const claveDelChip = (jugadorId: string) => `hoyo-dado:${jugadorId}`

/**
 * «Gana el hoyo» (hoyo dado, Regla 3.2b) en el scorer de grupo de un match de 2 (`darElHoyo`: el que pierde queda con
 * CONCEDE, igual que el scorer individual). Solo con el match en juego en el hoyo en pantalla: decidido el match (3&2)
 * los hoyos que siguen no se juegan y no hay chip. Guarda como un golpe: copia local al tiro, cola de pendientes y
 * envío en segundo plano. Deshacer o cambiar de ganador manda el borrado del CONCEDE (`QUITAR_CONCESION`) o devuelve
 * los golpes que el CONCEDE había reemplazado. Si el toque reemplaza golpes ya anotados, pide un 2º toque. Con la
 * tarjeta congelada (finalizando, cambiando quién anota) no cambia nada.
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
}): ((jugadorId: string) => HoyoDadoDeJugador | undefined) {
  const { pendingScoreConfirm, puedeCambiar } = useAntiToque(currentHole)
  const hoyo = matchResult?.holes.find(h => h.numero === currentHole)
  if (!hoyo || hoyo.afterMatchEnd) return () => undefined
  const scores = scoresRef.current

  const tocar = (ganadorId: string) => {
    if (congelada) return
    marcarInteraccion()
    const actual = scoresRef.current
    if (golpesQueReemplaza(jugadores, actual, currentHole, ganadorId) && !puedeCambiar(claveDelChip(ganadorId), currentHole, true)) return
    haptic([20, 40, 20])
    const previos = leerPreviosDelHoyoDado(codigo)
    const previosDelHoyo = Object.fromEntries(Object.entries(previos).map(([id, h]) => [id, h[String(currentHole)]]))
    const { scores: next, envio } = darElHoyo(jugadores, actual, currentHole, ganadorId, previosDelHoyo)
    // Golpes que el CONCEDE reemplaza: se guardan para devolverlos al deshacer. Quien deja de tener CONCEDE, sin previo.
    for (const [id, porHoyo] of Object.entries(envio)) {
      const h = String(currentHole)
      const delJugador = { ...(previos[id] ?? {}) }
      const antes = scoreDelHoyo(actual[id] ?? {}, currentHole)
      if (porHoyo[currentHole] === CONCEDE && typeof antes === 'number' && antes >= 1) delJugador[h] = antes
      else delete delJugador[h]
      previos[id] = delJugador
    }
    guardarPreviosDelHoyoDado(codigo, previos)
    // A la cola ANTES de enviar: el borrado no está en `next` (la tarjeta solo pierde la clave) y sin esto no viaja.
    for (const [id, porHoyo] of Object.entries(envio)) marcarPendientes(codigo, id, porHoyo)
    setScores(next)
    setHasUnsaved(true)
    saveGroupScores(codigo, next)
    void enviar(next)
  }

  const chipPorConfirmar = (id: string) => pendingScoreConfirm?.jugadorId === claveDelChip(id) && pendingScoreConfirm.hole === currentHole
  return (jugadorId: string) => ({
    estado: estadoDelHoyoDado(jugadores, scores, currentHole, jugadorId),
    porConfirmar: chipPorConfirmar(jugadorId),
    golpesPorReemplazar: jugadores.some(j => j.id !== jugadorId && chipPorConfirmar(j.id)),
    onTocar: () => tocar(jugadorId),
  })
}
