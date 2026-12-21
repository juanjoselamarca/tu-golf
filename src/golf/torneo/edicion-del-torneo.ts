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
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'

/** Los grupos con su tarjeta (`tournament_groups.ronda_libre_id`); null = no se pudo leer. */
export type GruposConTarjeta = ReadonlyArray<{ ronda_libre_id?: string | null }> | null

/**
 * ¿Hay tarjetas de grupo armadas? Las arma el inicio (`materializeGroupScorecard`) y heredan cancha, hoyos, formato,
 * modalidad y hándicap de juego. Un inicio que falló a medias puede dejarlas con el torneo aún en borrador o abierto
 * (y «Volver a borrador» no las borra): cambiar cualquiera de esas cosas ahí deja tarjetas mezcladas o un inicio que
 * no puede terminar. Por eso todo eso queda fijo mientras existan. null (no se pudo leer) cuenta como que sí.
 */
export function hayTarjetasArmadas(grupos: GruposConTarjeta): boolean {
  return grupos == null || juegaConTarjetasDeGrupo(grupos)
}

/** El motivo, UNA vez en la pantalla (arriba): lo que la tarjeta heredó quedó fijo al intentar iniciar. */
export const MOTIVO_FIJO_POR_TARJETAS =
  'Formato, modalidad, hoyos, cancha y hándicap de juego quedaron fijos: las tarjetas se armaron al intentar iniciar. Inicia el torneo.'
export const MOTIVO_TARJETAS_SIN_LEER = 'No pudimos revisar si las tarjetas ya se armaron. Recarga la página.'

/**
 * Por qué la configuración quedó fija por tarjetas armadas, con el torneo SIN empezar y sin golpes (empezado o con
 * golpes, cada fila ya dice lo suyo y es lo que manda). null si no aplica.
 */
export function motivoDeLasTarjetasArmadas(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): string | null {
  if (hasScores || !torneoSinEmpezar(status) || !hayTarjetasArmadas(grupos)) return null
  return grupos == null ? MOTIVO_TARJETAS_SIN_LEER : MOTIVO_FIJO_POR_TARJETAS
}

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

/** Un torneo de llave (`juegaConLlave(bracket_mode)`) juega match play: la llave y sus cruces dependen del formato. */
export const MOTIVO_FORMATO_FIJO_POR_LLAVE = 'Este torneo se juega con llave: el formato queda en match play.'

/** Por qué no se puede cambiar el formato; null si se puede. `conLlave`: `juegaConLlave(bracket_mode)`. */
export function motivoDelFormatoFijo(
  formatoActual: string,
  status: string | null | undefined,
  hasScores: boolean,
  grupos: GruposConTarjeta,
  conLlave = false,
): string | null {
  if (hasScores) return 'No se puede cambiar el formato después de que los jugadores comenzaron a scorear.'
  const porTarjetas = motivoDeLasTarjetasArmadas(status, hasScores, grupos)
  if (porTarjetas) return porTarjetas
  if (status != null && status !== 'draft') {
    return status === 'open' ? 'Para cambiar el formato, vuelve el torneo a borrador.' : 'El formato ya no se puede cambiar: el torneo empezó.'
  }
  if (conLlave) return MOTIVO_FORMATO_FIJO_POR_LLAVE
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
export function motivoDeLaModalidadFija(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): string | null {
  if (hasScores) return 'Ya hay golpes anotados: cambiarla cambiaría resultados ya jugados.'
  const porTarjetas = motivoDeLasTarjetasArmadas(status, hasScores, grupos)
  if (porTarjetas) return porTarjetas
  if (status == null || status === 'draft') return null
  if (status === 'open') return 'Con la inscripción abierta queda fija: los jugadores se inscribieron sabiendo cómo se juega. Para cambiarla, vuelve el torneo a borrador.'
  return 'Ya no se puede cambiar: el torneo empezó.'
}

/**
 * ¿Se puede cambiar el hándicap de juego (`tournaments.hcp_pct`)? Con el torneo sin empezar, sin golpes y sin
 * tarjetas armadas (`hayTarjetasArmadas`): las tarjetas heredan el % al armarse y nada antes guarda un HCP de juego
 * derivado de él (el panel y los matches lo calculan en vivo). La misma regla en la pantalla (`useEditarTorneo`) y en
 * el servidor (`guardarEdicionDelTorneo`).
 */
export function hcpPctEditable(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): boolean {
  return !hasScores && !hayTarjetasArmadas(grupos) && torneoSinEmpezar(status)
}

/**
 * La primera salida (`tournaments.first_tee_time`, la hora desde la que se arman los grupos) se cambia mientras el
 * torneo no empieza y no hay salidas armadas: con grupos ya armados la hora vive en cada grupo
 * (`tournament_groups.tee_time`) y cambiar la primera no los movería (revisión Fable 11b, P1). Sin poder leer los
 * grupos (null) queda fija: no se arriesga. La misma regla en la pantalla (`useEditarTorneo`) y en el servidor
 * (`guardarEdicionDelTorneo` lee los grupos y rechaza `salidas-armadas`; el UPDATE además exige el estado).
 */
export function primeraSalidaEditable(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): boolean {
  return !hasScores && torneoSinEmpezar(status) && grupos != null && grupos.length === 0
}

/** Por qué la primera salida quedó fija con el torneo empezado o con golpes. */
export const MOTIVO_PRIMERA_SALIDA_FIJA = 'La primera salida ya no se puede cambiar: el torneo empezó.'
/** Por qué quedó fija con las salidas armadas: la hora se cambia grupo a grupo. */
export const MOTIVO_PRIMERA_SALIDA_CON_SALIDAS = 'Las salidas ya están armadas: la hora se cambia en Grupos.'

/** Por qué la primera salida quedó fija (`primeraSalidaEditable`). */
export function motivoDeLaPrimeraSalidaFija(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): string {
  if (hasScores || !torneoSinEmpezar(status)) return MOTIVO_PRIMERA_SALIDA_FIJA
  if (grupos == null) return 'No pudimos revisar las salidas armadas: recarga la página para cambiarla.'
  return MOTIVO_PRIMERA_SALIDA_CON_SALIDAS
}

/** Por qué la cancha quedó fija (`canchaDelTorneoBloqueada`). */
export function motivoDeLaCanchaFija(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): string {
  if (hasScores) return 'La cancha ya no se puede cambiar: ya hay golpes anotados.'
  return motivoDeLasTarjetasArmadas(status, hasScores, grupos) ?? 'La cancha ya no se puede cambiar: el torneo empezó.'
}

/** Por qué los hoyos quedaron fijos (`estructuraDelTorneoBloqueada`), en «Editar torneo» y en el selector de Preparar. */
export function motivoDeLosHoyosFijos(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): string {
  if (hasScores) return 'No se puede cambiar el número de hoyos después de que los jugadores comenzaron a scorear.'
  const porTarjetas = motivoDeLasTarjetasArmadas(status, hasScores, grupos)
  if (porTarjetas) return porTarjetas
  return status === 'open' ? 'Para cambiar los hoyos, vuelve el torneo a borrador.' : 'Los hoyos ya no se pueden cambiar: el torneo empezó.'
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
export function motivoDeLosEquiposFijos(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): string | null {
  if (hasScores) return 'Ya hay golpes anotados: los equipos quedan como están.'
  const porTarjetas = motivoDeLasTarjetasArmadas(status, hasScores, grupos)
  if (porTarjetas) return porTarjetas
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
