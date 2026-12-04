/**
 * src/lib/torneo/pantalla-de-la-salida.ts
 *
 * FUENTE ÚNICA de «estas tarjetas se anotan en UNA pantalla»: el anotador que tiene varias tarjetas de grupo en la misma
 * salida (`seAnotanJuntas`, `src/golf/torneo/salidas.ts`) las anota juntas, con un hoyo y una barra Anterior / Siguiente.
 * La usan el scorer (`useSalidaDelAnotador`, qué pantalla abre) y la portada del evento (un botón por pantalla).
 *
 * - `copa`: match play de una copa (Ryder): los matches de la salida (M3 + M4). Vale desde una tarjeta (la pantalla de
 *   la copa también trae su tablero y su cierre al match en la copa).
 * - `parejas`: bola compartida de un torneo (scramble del Padre-Hijo): las parejas de la salida. Solo con dos o más
 *   tarjetas: una pareja sola se anota en el scorer de siempre.
 */

import { isMatchPlayFormat, isSharedBallFormat } from '@/golf/formats'
import { destinoDeLaTarjetaEnLaCopa } from './match-en-la-copa'

export type TipoDeSalida = 'copa' | 'parejas'

/** ¿El formato de la tarjeta puede ir en la pantalla de la salida? Sin esto no vale la pena leer su torneo. */
export function formatoConPantallaDeSalida(formatoDeLaRonda: string | null | undefined): boolean {
  return isMatchPlayFormat(formatoDeLaRonda) || isSharedBallFormat(formatoDeLaRonda)
}

/**
 * Qué pantalla de salida le corresponde a una tarjeta de grupo, o null (el scorer de siempre).
 * `torneo`: el torneo de la tarjeta (`fetchTorneoDeLaTarjeta`); null/undefined = ronda libre suelta o no se sabe.
 */
export function tipoDeSalidaDeLaTarjeta(
  formatoDeLaRonda: string | null | undefined,
  torneo: Parameters<typeof destinoDeLaTarjetaEnLaCopa>[0],
): TipoDeSalida | null {
  if (!torneo?.slug) return null
  if (isMatchPlayFormat(formatoDeLaRonda)) return destinoDeLaTarjetaEnLaCopa(torneo) ? 'copa' : null
  if (isSharedBallFormat(formatoDeLaRonda)) return 'parejas'
  return null
}

/** ¿Con `cuantas` tarjetas del anotador en la salida se abre la pantalla de la salida? */
export function abreLaPantallaDeLaSalida(tipo: TipoDeSalida | null, cuantas: number): boolean {
  if (tipo === 'copa') return cuantas >= 1
  if (tipo === 'parejas') return cuantas >= 2
  return false
}
