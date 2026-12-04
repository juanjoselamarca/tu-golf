/**
 * src/golf/torneo/salidas.ts
 *
 * Las salidas de un torneo: grupos que parten juntos del tee. FUENTE ÚNICA de «misma salida» para el panel del
 * organizador (las cuentas de la salida, `cuentasPorSalida`) y para el anotador de la copa (las tarjetas que un
 * mismo celular anota en una sola pantalla).
 */

import { isMatchPlayFormat, isSharedBallFormat } from '@/golf/formats'

/**
 * Cuántos grupos del torneo parten juntos del tee, por defecto, al generar horarios: en match play cada grupo es un
 * match y salen dos; en parejas de una sola bola (scramble/foursome de 2) salen dos parejas. En el resto, el grupo ya
 * es la salida. El comité lo cambia en el panel.
 */
export function gruposPorSalidaPorDefecto(formato: string | null | undefined, tamanoDeEquipo: number): number {
  if (isMatchPlayFormat(formato)) return 2
  if (isSharedBallFormat(formato) && tamanoDeEquipo === 2) return 2
  return 1
}

/**
 * La hora «HH:MM» de cada grupo, en orden: `gruposPorSalida` grupos comparten hora y la siguiente salida parte
 * `intervaloMin` después. Los que comparten hora son la misma salida (`mismaSalida`): se anotan en una pantalla.
 */
/**
 * Cómo se le dice al grupo de salida según el formato: en match play cada grupo es un match; en formatos de equipo,
 * un equipo. FUENTE ÚNICA de la palabra para la sección Grupos, sus avisos y la hoja de inicio.
 */
export function unidadDelGrupo(esMatchPlay: boolean, esEquipo: boolean): { uno: string; varios: string } {
  if (esMatchPlay) return { uno: 'match', varios: 'matches' }
  return esEquipo ? { uno: 'equipo', varios: 'equipos' } : { uno: 'grupo', varios: 'grupos' }
}

/** Tope de grupos que comparten una hora: una salida es a lo más un fourball de matches o cuatro parejas. */
export const MAX_GRUPOS_POR_SALIDA = 4

export function horasDeSalida(cuantos: number, inicio: string, intervaloMin: number, gruposPorSalida: number): string[] {
  const [h0, m0] = inicio.split(':').map(Number)
  const porSalida = Math.max(1, Math.floor(gruposPorSalida) || 1)
  return Array.from({ length: cuantos }, (_, i) => {
    const total = h0 * 60 + m0 + Math.floor(i / porSalida) * intervaloMin
    return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`
  })
}

/** Hora de salida de un grupo (`tournament_groups.tee_time`); null = sin hora asignada. */
type HoraDeSalida = string | null | undefined

/**
 * ¿Dos grupos salen juntos? Misma hora de salida, y conocida: dos grupos sin hora NO son la misma salida (sin hora no
 * se sabe con quién sale cada uno, y unirlos pondría en una pantalla tarjetas que se juegan en otro momento).
 */
export function mismaSalida(a: HoraDeSalida, b: HoraDeSalida): boolean {
  return a != null && b != null && a === b
}

/** Lo que una tarjeta de grupo necesita para saber si se anota junto a otra. */
export interface TarjetaDeLaSalida {
  teeTime: HoraDeSalida
  /** `rondas_libres.hoyo_inicio`. */
  hoyoInicio: number | null
  /** `rondas_libres.holes`. */
  holes: number | null
}

/**
 * ¿Estas dos tarjetas se anotan en la misma pantalla? Misma salida (`mismaSalida`) y los mismos hoyos: con otro hoyo
 * de inicio u otra cantidad de hoyos, el hoyo en pantalla no sería el mismo para las dos.
 */
export function seAnotanJuntas(a: TarjetaDeLaSalida, b: TarjetaDeLaSalida): boolean {
  return mismaSalida(a.teeTime, b.teeTime) && a.hoyoInicio === b.hoyoInicio && a.holes === b.holes
}
