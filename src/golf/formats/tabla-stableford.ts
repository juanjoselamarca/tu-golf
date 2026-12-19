// src/golf/formats/tabla-stableford.ts
//
// FUENTE ÚNICA de «con qué tabla de puntos juega este torneo». La tabla propia solo existe en el formato Stableford
// (`tournaments.stableford_points`, migración 20261219120000); null, una columna que todavía no existe en la base, un
// valor inválido o cualquier otro formato juegan con la oficial R&A. No se re-exporta desde `./index` (este archivo lo
// importa): se importa por su ruta.

import {
  TABLA_STABLEFORD_OFICIAL,
  esTablaStablefordValida,
  sonPuntosOficiales,
  type TablaStableford,
} from '../core/stableford-score'
import { isStablefordFormat, resolveFormatoJuego } from './index'

export interface TorneoConTablaStableford {
  formato_juego?: string | null
  format?: string | null
  /** `tournaments.stableford_points`. Ausente si la base todavía no tiene la columna. */
  stableford_points?: unknown
}

export function tablaStablefordDelTorneo(torneo: TorneoConTablaStableford | null | undefined): TablaStableford {
  if (!torneo || !isStablefordFormat(resolveFormatoJuego(torneo))) return TABLA_STABLEFORD_OFICIAL
  const t = torneo.stableford_points
  if (!esTablaStablefordValida(t)) return TABLA_STABLEFORD_OFICIAL
  return soloLaTabla(t)
}

/** ¿El torneo juega con puntos propios? (para decir «Stableford · puntos propios»). */
export function juegaConPuntosPropios(torneo: TorneoConTablaStableford | null | undefined): boolean {
  return !sonPuntosOficiales(tablaStablefordDelTorneo(torneo))
}

/** Lo que se agrega al nombre del formato cuando el torneo juega con su tabla («Stableford · puntos propios»). */
export const COPY_PUNTOS_PROPIOS = 'puntos propios'

/**
 * El nombre del formato tal como se muestra, más « · puntos propios» si el torneo juega con su tabla (ficha, invitación,
 * cabecera del board). Con la oficial u otro formato, la etiqueta tal cual.
 */
export function conPuntosPropios(etiqueta: string, torneo: TorneoConTablaStableford | null | undefined): string {
  return juegaConPuntosPropios(torneo) ? `${etiqueta} · ${COPY_PUNTOS_PROPIOS}` : etiqueta
}

/**
 * La tabla de una RONDA LIBRE: `rondas_libres.stableford_points`, que `startTournament` copia del torneo al crear la
 * tarjeta de cada grupo (migración 20261219130000). Una ronda libre suelta (null), una base sin la columna, un valor
 * inválido u otro formato: la oficial. Misma regla que `tablaStablefordDelTorneo`: la ronda también tiene
 * `formato_juego` y `stableford_points`.
 */
export function tablaStablefordDeLaRonda(
  ronda: { formato_juego?: string | null; stableford_points?: unknown } | null | undefined,
): TablaStableford {
  return tablaStablefordDelTorneo(ronda ? { formato_juego: ronda.formato_juego ?? null, stableford_points: ronda.stableford_points } : null)
}

/**
 * La tabla de una tarjeta del HISTORIAL (`historical_rounds`): la que la tarjeta de un torneo con puntos propios
 * guardó en `metadata.stableford_points` (`filaHistorialRondaLibre`). Sin ella (ronda suelta, importada, oficial):
 * la oficial. Así la tarjeta guardada suma lo mismo que el jugador vio en el torneo.
 */
export function tablaStablefordDeLaFilaHistorica(
  fila: { formato_juego?: string | null; metadata?: unknown } | null | undefined,
): TablaStableford {
  const metadata = fila?.metadata
  const guardada = metadata && typeof metadata === 'object' ? (metadata as { stableford_points?: unknown }).stableford_points : undefined
  return tablaStablefordDeLaRonda(fila ? { formato_juego: fila.formato_juego ?? null, stableford_points: guardada } : null)
}

type ConfigConTabla = {
  format?: string | null
  stableford_config?: { points_table?: Partial<TablaStableford> | null } | null
}

/**
 * La tabla propia del borrador que el motor va a aplicar: la de un Stableford que no es la oficial y es válida. Null
 * si no hay (oficial, otro formato) o si todavía no es válida (el organizador la está escribiendo: el validador lo
 * marca). No lanza: la usa el ejemplo del paso 3 mientras se escribe.
 */
export function tablaPropiaDelBorrador(config: ConfigConTabla): TablaStableford | null {
  if (!isStablefordFormat(config.format ?? null)) return null
  const tabla = config.stableford_config?.points_table
  if (!tabla || sonPuntosOficiales(tabla) || !esTablaStablefordValida(tabla)) return null
  return soloLaTabla(tabla)
}

/**
 * Lo que se guarda en `tournaments.stableford_points` al publicar, duplicar o editar: `tablaPropiaDelBorrador` (null =
 * oficial). Una tabla propia inválida LANZA: el validador del borrador la frena antes, y guardarla como «oficial» en
 * silencio cambiaría los puntos que el organizador eligió.
 */
export function tablaParaGuardar(config: ConfigConTabla): TablaStableford | null {
  const propia = tablaPropiaDelBorrador(config)
  if (propia) return propia
  const tabla = config.stableford_config?.points_table
  if (isStablefordFormat(config.format ?? null) && tabla && !sonPuntosOficiales(tabla)) {
    throw new Error('La tabla de puntos Stableford no es válida')
  }
  return null
}

/** Copia solo las 6 claves: lo que venga de más en el JSON no viaja al motor ni a la base. */
function soloLaTabla(t: TablaStableford): TablaStableford {
  return {
    albatross_or_better: t.albatross_or_better,
    eagle: t.eagle,
    birdie: t.birdie,
    par: t.par,
    bogey: t.bogey,
    double_or_worse: t.double_or_worse,
  }
}
