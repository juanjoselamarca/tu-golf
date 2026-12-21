// Cómo arranca «Nuevo torneo» sin borrador en la URL: el editor se abre al tiro, sin preguntar por dónde empezar (era un
// toque en cada torneo y casi siempre el mismo). Las otras formas quedan a un toque desde el editor.

import type { EventoNuevo } from './evento-nuevo'

export type Arranque =
  /** Repetir un torneo (`?repetir=<id>`, desde su tarjeta en Mis Torneos). */
  | { tipo: 'repetir'; torneoId: string }
  /** Segundo torneo de un evento: con la cancha, la fecha y los hoyos del primero. `borradorId`: uno en blanco que reusar. */
  | { tipo: 'junto'; borradorId: string | null }
  | { tipo: 'cero'; borradorId: string | null }

export const PARAM_REPETIR = 'repetir'

export function rutaRepetirTorneo(torneoId: string): string {
  return `/organizador/nuevo?${new URLSearchParams({ [PARAM_REPETIR]: torneoId }).toString()}`
}

/** `null` = viene un borrador en la URL: se abre ese. */
export function arranqueDeLaPagina({ draft, repetir, evento, borradorEnBlancoId }: {
  draft?: string
  repetir?: string
  evento: EventoNuevo | null
  borradorEnBlancoId: string | null
}): Arranque | null {
  if (draft) return null
  if (evento?.paso === 'segundo') return { tipo: 'junto', borradorId: borradorEnBlancoId }
  if (repetir && !evento) return { tipo: 'repetir', torneoId: repetir }
  return { tipo: 'cero', borradorId: borradorEnBlancoId }
}
