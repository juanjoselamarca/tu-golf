// «Evento de dos formatos» desde Nuevo torneo (Juanjo 5-dic, LB Open): el organizador pone el nombre del evento, crea
// el primer torneo con el editor de siempre, después el segundo (puede partir en blanco con la cancha, la fecha y los
// hoyos del primero: el formato, los equipos y las categorías son de cada torneo) y al crear el segundo quedan vinculados solos, el primero arriba en la portada. El paso vive en la URL
// para que una recarga no lo pierda. Reglas puras; el cableado está en el editor y sus hooks.

import { NOMBRE_EVENTO_MAX, nombreDelEventoValido } from '@/golf/torneo/dos-formatos'
import type { TournamentConfig } from '@/lib/draft/types'

/** El primer torneo del evento, ya creado: el segundo se juega junto a él. */
export interface PrimerTorneoDelEvento {
  id: string
  slug: string
  name: string
  course_id: string | null
  /** `tournaments.date_start` (date, YYYY-MM-DD). */
  date_start: string | null
  hole_count: 9 | 18
}

export type EventoNuevo =
  | { paso: 'primero'; nombre: string }
  | { paso: 'segundo'; nombre: string; primero: PrimerTorneoDelEvento }

export const PARAM_EVENTO = 'evento'
export const PARAM_EVENTO_CON = 'eventoCon'

/** El nombre del evento tal como llega en la URL; null si no sirve (vacío o más largo que lo que acepta la base). */
export function nombreDelEventoDeLaUrl(valor: string | undefined | null): string | null {
  if (typeof valor !== 'string') return null
  const n = valor.trim().replace(/\s+/g, ' ')
  return nombreDelEventoValido(n) ? n.slice(0, NOMBRE_EVENTO_MAX) : null
}

/** Los parámetros del evento para la URL del editor (`&evento=…&eventoCon=…`), o '' fuera de un evento. */
export function parametrosDelEvento(evento: EventoNuevo | null): string {
  if (!evento) return ''
  const p = new URLSearchParams({ [PARAM_EVENTO]: evento.nombre })
  if (evento.paso === 'segundo') p.set(PARAM_EVENTO_CON, evento.primero.slug)
  return `&${p.toString()}`
}

/** El editor arrancando el primer torneo del evento. */
export function rutaDelPrimerTorneo(nombre: string): string {
  return `/organizador/nuevo?${new URLSearchParams({ [PARAM_EVENTO]: nombre }).toString()}`
}

/** El editor arrancando el segundo torneo, que se juega junto al primero (`slugDelPrimero`). */
export function rutaDelSegundoTorneo(nombre: string, slugDelPrimero: string): string {
  return `/organizador/nuevo?${new URLSearchParams({ [PARAM_EVENTO]: nombre, [PARAM_EVENTO_CON]: slugDelPrimero }).toString()}`
}

/**
 * El segundo torneo arranca con la cancha, la fecha y los hoyos del primero (se juegan el mismo día en la misma
 * cancha). El hoyo de salida no se copia: depende del formato de cada uno y lo elige el organizador en «Cancha».
 */
export function configJuntoAlPrimero(primero: PrimerTorneoDelEvento, config: TournamentConfig): Partial<TournamentConfig> {
  const partial: Partial<TournamentConfig> = {
    rounds: config.rounds.map((r, i) =>
      i === 0
        ? { ...r, course_id: primero.course_id ?? r.course_id, hole_count: primero.hole_count, date: primero.date_start ?? r.date }
        : r,
    ),
  }
  // La fecha de inicio ES la de la ronda 1.
  if (primero.date_start) partial.date_start = primero.date_start
  return partial
}

/** «Torneo 1 de 2» / «Torneo 2 de 2»: el aviso arriba del editor y del arranque. */
export function pasoDelEvento(evento: EventoNuevo): string {
  return evento.paso === 'primero' ? 'Torneo 1 de 2' : 'Torneo 2 de 2'
}
