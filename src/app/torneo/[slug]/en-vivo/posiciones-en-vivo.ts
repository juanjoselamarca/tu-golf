// Posiciones con empates estilo golf ("T2") de las tablas del torneo en vivo.
//
// La posición es dentro de la competencia (todo el field, o la categoría elegida):
// un filtro de VISTA (grupo de salida, "Solo mi grupo") no cambia el lugar de nadie.
// Por eso se calcula sobre la lista sin esos filtros y se busca por id.

import type { LiveMode, LivePlayer, LiveTeam } from './types'
import { esPrimerLugar, etiquetasConRespaldo } from '@/golf/core/posiciones'
import { hasPlayData } from '@/golf/leaderboard/board-rules'

export type PosicionesPorId = ReadonlyMap<string, string | null>

const noSalio = (f: { thru: number }) => !hasPlayData({ holesPlayed: f.thru })

/** Jugadores en el orden del motor. Respaldo sin clave: mismo vs par (o puntos en stableford). */
export function posicionesDeJugadores(players: readonly LivePlayer[], stableford: boolean): PosicionesPorId {
  const etiquetas = etiquetasConRespaldo(
    players,
    (p) => p.clave_empate,
    (a, b) => (stableford ? (a.points_total ?? 0) === (b.points_total ?? 0) : a.vs_par === b.vs_par),
    noSalio,
  )
  return new Map(players.map((p, i) => [p.id, etiquetas[i]]))
}

/** Equipos en el orden del motor (con countback). Respaldo sin clave: mismo vs par. */
export function posicionesDeEquipos(teams: readonly LiveTeam[]): PosicionesPorId {
  const etiquetas = etiquetasConRespaldo(teams, (t) => t.clave_empate, (a, b) => a.vs_par === b.vs_par, noSalio)
  return new Map(teams.map((t, i) => [t.id, etiquetas[i]]))
}

/** Quién va primero en la tabla de equipos: el o los equipos en el primer lugar y su score (vs par, el de la tabla). */
export interface LiderDeEquipos {
  /** Ids de los equipos en el 1º, en el orden de `nombres`. */
  ids: string[]
  nombres: string[]
  vsPar: number
}

/**
 * Los que la tabla de equipos pone en el primer lugar (mismo orden del motor y mismas posiciones, con countback), para
 * decirlo fuera de la tabla (la portada del evento). `null` si nadie ha jugado un hoyo, o si la tabla viene en otro modo
 * que el del torneo (la vista bruta de un torneo neto): un «Lidera» en bruto contradiría el neto del en vivo con sesión.
 */
export function liderDeEquipos(teams: readonly LiveTeam[], modoDelTorneo: LiveMode): LiderDeEquipos | null {
  if (teams.some((t) => t.modo !== undefined && t.modo !== modoDelTorneo)) return null
  const posiciones = posicionesDeEquipos(teams)
  const primeros = teams.filter((t) => esPrimerLugar(posiciones.get(t.id)))
  if (primeros.length === 0) return null
  return { ids: primeros.map((t) => t.id), nombres: primeros.map((t) => t.name), vsPar: primeros[0].vs_par }
}
