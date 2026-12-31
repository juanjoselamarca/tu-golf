// A quién anota el scorer individual y en qué hoyo, al abrirlo y al volver a cargar la ronda con el scorer abierto
// (reintento sin señal, o la ronda cambió: `useHandicapsDelScorer` → `alCambiarLaRonda`). Una recarga nunca cambia en
// silencio el jugador al que se le anota ni saca al golfista del hoyo en que está (Opus PR2 v4 P1/P2).

import { hoyoParaRetomar, hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'

export interface SeleccionDelScorer {
  /** Jugador elegido y fijo (sin pestañas); `null` = se muestra el selector de jugador. */
  seleccionado: string | null
  /** Jugador cuyos datos se cargan (con el selector a la vista, el primero). */
  activo: string | null
  /** Hoyo en pantalla; `null` = no se toca. */
  hoyo: number | null
  /**
   * Id del jugador al que se anotaba (o el del link `?j=`) que ya no está en la ronda: el scorer no anota a nadie y lo
   * dice, también en las recargas siguientes. Pasarse a otro en silencio pondría golpes en la tarjeta de otro jugador
   * (Opus PR2 v5 P1, v6 P2). `null` = se anota con normalidad.
   */
  fueraDe: string | null
}

/** Lo que había en pantalla antes de una recarga (`useRondaScoreData`). */
export interface PantallaDelScorer {
  seleccionado: string | null
  hoyo: number
  fueraDe: string | null
}

export function seleccionDelScorer(args: {
  jugadores: ReadonlyArray<{ id: string; user_id?: string | null }>
  hoyoInicio: number | null | undefined
  holes: number
  scores: Record<string, Record<number, number>>
  jugadorParam: string | null
  authUserId: string | null
  /** Lo que había en pantalla antes de esta carga; `null` en la primera. */
  anterior: PantallaDelScorer | null
}): SeleccionDelScorer {
  const { jugadores, scores, jugadorParam, authUserId, anterior } = args
  const orden = hoyosDeLaRonda(args.hoyoInicio ?? 1, args.holes)
  const existe = (id: string | null | undefined): id is string => !!id && jugadores.some(j => j.id === id)
  const paraRetomar = (id: string) => {
    const ex = scores[id] ?? {}
    return hoyoParaRetomar(orden, h => ex[h] != null)
  }

  // Recarga con un jugador ya elegido que sigue en la ronda: se queda con él, y en su hoyo si la vuelta aún lo tiene.
  if (anterior && existe(anterior.seleccionado)) {
    const hoyo = orden.includes(anterior.hoyo) ? anterior.hoyo : paraRetomar(anterior.seleccionado)
    return { seleccionado: anterior.seleccionado, activo: anterior.seleccionado, hoyo, fueraDe: null }
  }
  const fuera = (id: string): SeleccionDelScorer => ({ seleccionado: null, activo: null, hoyo: null, fueraDe: id })
  if (anterior?.seleccionado != null) return fuera(anterior.seleccionado)
  if (anterior?.fueraDe != null) return fuera(anterior.fueraDe)
  if (jugadorParam && !existe(jugadorParam)) return fuera(jugadorParam)

  const matched = authUserId ? jugadores.find(j => j.user_id === authUserId)?.id : undefined
  const preselect = jugadorParam ?? matched ?? (jugadores.length === 1 ? jugadores[0]?.id : undefined)
  if (preselect) return { seleccionado: preselect, activo: preselect, hoyo: paraRetomar(preselect), fueraDe: null }
  // Varios jugadores y nadie elegido: el selector.
  return { seleccionado: null, activo: jugadores[0]?.id ?? null, hoyo: null, fueraDe: null }
}
