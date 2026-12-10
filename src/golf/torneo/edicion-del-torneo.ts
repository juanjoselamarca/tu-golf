// src/golf/torneo/edicion-del-torneo.ts
//
// Qué se puede cambiar de la estructura de un torneo ya creado («Editar torneo»), y qué se le dice al organizador
// cuando no se puede. Antes el formulario ofrecía los seis formatos a cualquier torneo: a una copa Match Play o a un
// Scramble le mostraba Stroke Play y Stableford como si cambiar fuera inocuo, y guardar solo escribía `format`
// (sin equipos, matches, modalidad ni % de hándicap acordes).
//
// Regla: solo se cambia entre formatos que comparten estructura —los individuales que se juegan igual (Stroke Play
// ↔ Stableford)—. Una copa (match play) o un torneo por equipos quedan con su formato: sus equipos, parejas y
// matches dependen de él. Si eso debe poder cambiarse es una decisión de producto pendiente (reportada).

import { FORMAT_META, type FormatoJuego } from '@/golf/core/rules'

export interface FormatoElegible {
  value: FormatoJuego
  label: string
  desc: string
}

/** Formatos individuales que se intercambian sin tocar equipos, parejas ni matches. */
const INTERCAMBIABLES: ReadonlyArray<FormatoJuego> = ['stroke_play', 'stableford']

const elegible = (f: FormatoJuego): FormatoElegible => ({ value: f, label: FORMAT_META[f].label, desc: FORMAT_META[f].description })

/**
 * Los formatos que se pueden elegir al editar un torneo con este formato. Con uno solo, el formato queda fijo.
 * Un formato que no está en FORMAT_META (personalizado, skins) devuelve [] y la pantalla lo muestra fijo con su nombre.
 */
export function formatosParaElegirAlEditar(formatoActual: string): FormatoElegible[] {
  if ((INTERCAMBIABLES as readonly string[]).includes(formatoActual)) return INTERCAMBIABLES.map(elegible)
  return formatoActual in FORMAT_META ? [elegible(formatoActual as FormatoJuego)] : []
}

/** Por qué no se puede cambiar el formato; null si se puede. */
export function motivoDelFormatoFijo(
  formatoActual: string,
  status: string | null | undefined,
  hasScores: boolean,
): string | null {
  if (hasScores) return 'No se puede cambiar el formato después de que los jugadores comenzaron a scorear.'
  if (status != null && status !== 'draft') {
    return status === 'open' ? 'Para cambiar el formato, vuelve el torneo a borrador.' : 'El formato ya no se puede cambiar: el torneo empezó.'
  }
  if (formatosParaElegirAlEditar(formatoActual).length > 1) return null
  if (FORMAT_META[formatoActual as FormatoJuego]?.category === 'head_to_head') {
    return 'En match play el formato queda fijo: los equipos y los matches dependen de él.'
  }
  if (FORMAT_META[formatoActual as FormatoJuego]?.category === 'team') {
    return 'En un torneo por equipos el formato queda fijo: las parejas dependen de él.'
  }
  return 'Este formato no se cambia desde aquí.'
}
