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
import { isMatchPlayFormat, isTeamFormat } from '@/golf/formats'
import { gruposFijos, torneoSinEmpezar } from '@/golf/tournament-status'
import { juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'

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
  if (isMatchPlayFormat(formatoActual)) return 'En match play el formato queda fijo: los equipos y los matches dependen de él.'
  if (isTeamFormat(formatoActual)) return 'En un torneo por equipos el formato queda fijo: las parejas dependen de él.'
  return 'Este formato no se cambia desde aquí.'
}

/**
 * Por qué la modalidad (Gross/Neto) y los nombres de los equipos de la copa ya no se cambian; null si se puede
 * (borrador sin golpes, decisión de Juanjo 10-dic). Con el torneo abierto los jugadores ya se inscribieron
 * sabiendo cómo se juega, y el neto cambia el hándicap con que se arman los matches.
 */
export function motivoDeLaModalidadFija(status: string | null | undefined, hasScores: boolean): string | null {
  if (hasScores) return 'Ya hay golpes anotados: cambiarla cambiaría resultados ya jugados.'
  if (status == null || status === 'draft') return null
  if (status === 'open') return 'Con la inscripción abierta queda fija: los jugadores se inscribieron sabiendo cómo se juega. Para cambiarla, vuelve el torneo a borrador.'
  return 'Ya no se puede cambiar: el torneo empezó.'
}

/**
 * ¿Se puede cambiar el hándicap de juego (`tournaments.hcp_pct`)? Solo mientras los grupos no son fijos
 * (`gruposFijos`: torneo sin empezar y ningún grupo con su tarjeta armada) y sin golpes. Las tarjetas heredan el % al
 * armarse (`materializeGroupScorecard`); un inicio que falló a medias puede dejar tarjetas armadas con el torneo aún
 * en borrador o abierto, y cambiar el % ahí dejaría el torneo con dos netos. Nada antes de armarlas guarda un HCP de
 * juego derivado del % (el panel y los matches lo calculan en vivo).
 * `grupos` null = no se pudo leer: se trata como fijo (mejor no dejar cambiarlo que arriesgar dos netos).
 * La misma regla en la pantalla (`useEditarTorneo`) y en el servidor (`guardarEdicionDelTorneo`).
 */
export function hcpPctEditable(
  status: string | null | undefined,
  hasScores: boolean,
  grupos: ReadonlyArray<{ ronda_libre_id?: string | null }> | null,
): boolean {
  return !hasScores && grupos != null && !gruposFijos(status, grupos)
}

/**
 * Por qué el % quedó fijo con el torneo SIN empezar (empezado lo dice la Modalidad, justo arriba; con golpes, igual).
 * El caso: un inicio que falló a medias dejó tarjetas armadas. null si no hay nada que explicar.
 */
export function motivoDelHcpPctFijo(
  status: string | null | undefined,
  hasScores: boolean,
  grupos: ReadonlyArray<{ ronda_libre_id?: string | null }> | null,
): string | null {
  if (hasScores || !torneoSinEmpezar(status)) return null
  if (grupos == null) return 'No pudimos revisar las tarjetas de los grupos. Recarga la página.'
  return juegaConTarjetasDeGrupo(grupos) ? 'Las tarjetas de los grupos ya se armaron con este %.' : null
}

/** La explicación bajo el selector del % (crear y editar dicen lo mismo). */
export function explicacionDelHcpPct(formato: string | null | undefined): string {
  if (formato === 'best_ball') {
    return 'Cada jugador juega con este porcentaje de su hándicap de cancha, y cuenta la mejor bola neta del equipo en cada hoyo.'
  }
  const base = 'Cada jugador juega con este porcentaje de su hándicap de cancha.'
  return isMatchPlayFormat(formato)
    ? `${base} En Match Play los golpes son el 100 % de la diferencia entre hándicaps de juego.`
    : base
}

/** Por qué los nombres de los equipos de la copa ya no se cambian; null si se puede (misma regla que la modalidad). */
export function motivoDeLosEquiposFijos(status: string | null | undefined, hasScores: boolean): string | null {
  if (hasScores) return 'Ya hay golpes anotados: los equipos quedan como están.'
  if (status == null || status === 'draft') return null
  if (status === 'open') return 'Con la inscripción abierta los equipos quedan fijos: los jugadores ya eligieron el suyo. Para renombrarlos, vuelve el torneo a borrador.'
  return 'Ya no se pueden cambiar: el torneo empezó.'
}

/**
 * Error de la fecha de inicio con varias rondas: no puede quedar después de la ronda 2 (la que le sigue); sin su
 * fecha, de la última. Se pueden jugar dos rondas el mismo día, así que igual vale. La usan la pantalla y el servidor.
 */
export function errorDeLaFechaDeInicio(
  fecha: string,
  t: { total_rounds: number | null | undefined; fecha_ronda_2: string | null | undefined; date_end: string | null | undefined },
): string | null {
  if ((t.total_rounds ?? 1) <= 1) return null
  const tope = t.fecha_ronda_2 ?? t.date_end
  if (!tope || fecha <= tope) return null
  return t.fecha_ronda_2 ? 'La fecha no puede quedar después de la ronda 2.' : 'La fecha no puede quedar después de la última ronda.'
}

/** Error de los nombres de los equipos de la copa (vacíos o repetidos, sin mirar mayúsculas); null si están bien. */
export function errorDeLosNombresDeEquipos(nombres: ReadonlyArray<string>): string | null {
  const limpios = nombres.map((n) => n.trim().toLowerCase())
  if (limpios.some((n) => !n)) return 'Cada equipo necesita un nombre.'
  if (new Set(limpios).size < limpios.length) return 'Los dos equipos no pueden llamarse igual.'
  return null
}
