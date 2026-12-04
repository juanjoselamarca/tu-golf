/**
 * src/golf/torneo/salidas.ts
 *
 * Las salidas de un torneo: grupos que parten juntos del tee. FUENTE ÚNICA de «misma salida» para el panel del
 * organizador (las cuentas de la salida, `cuentasPorSalida`) y para el anotador de la copa (las tarjetas que un
 * mismo celular anota en una sola pantalla).
 */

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
