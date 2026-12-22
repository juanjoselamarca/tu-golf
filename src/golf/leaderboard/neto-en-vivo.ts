// src/golf/leaderboard/neto-en-vivo.ts
//
// FUENTE ÚNICA del neto que muestra la tabla EN VIVO de las copas de 9 hoyos por parejas.
//
// Decisión de Juanjo (PM, 8-dic, para el LB Open): en el leaderboard en vivo de las copas de stroke play neto de 9
// hoyos (Padre-Hijo: scramble de parejas, hoyos 10-18) la columna NETO resta TODOS los golpes de la pareja
// (`handicap_equipo_juego`) apenas se cierra el primer hoyo jugado. No se reparten hoyo a hoyo por SI.
// Ejemplo: la pareja recibe 6, va en el hoyo 6 con gross +2 → neto −4 (antes −2, con 4 de los 6 golpes repartidos).
//
// Alcance: solo el neto DURANTE la vuelta. Con la tarjeta terminada el neto es el del motor (`overUnderNeto`, golpes
// por SI), que da lo mismo porque los golpes repartidos en los nueve hoyos suman el hándicap entero. El desempate
// (countback hoyo a hoyo) no cambia: lee el neto por hoyo del motor y solo corre con todas las tarjetas terminadas.

import { isSharedBallFormat, netoSeAplicaAlTotal } from '@/golf/formats'
import { torneoAceptaScores } from '@/golf/tournament-live-status'
import { torneoSinEmpezar } from '@/golf/tournament-status'

/** Lo que el predicado necesita del torneo. */
export interface TorneoParaNetoEnVivo {
  /** `tournaments.hole_count`: hoyos de la vuelta. */
  hole_count: number | null | undefined
  /** Formato REAL del torneo (`resolveFormatoJuego`). */
  formato: string | null | undefined
  /** Modo con que se calcula la vista (en la vista bruta es gross: no aplica). */
  modo: string | null | undefined
  /** `tournaments.status`: solo mientras el torneo recibe golpes; cerrado, el neto es el final del motor. */
  status: string | null | undefined
}

/**
 * ¿La tabla en vivo de este torneo resta el hándicap COMPLETO de la pareja desde el primer hoyo? Torneo de 9 hoyos,
 * bola compartida (scramble, foursome: un hándicap por pareja) en neto al total (`netoSeAplicaAlTotal`) y en juego.
 * Match play, best ball (golpes por jugador), stroke play individual, torneos de 18 y rondas libres no entran.
 */
export function netoEnVivoRestaElHcpCompleto(torneo: TorneoParaNetoEnVivo): boolean {
  return rondaConFormaDeCopa({ hoyos: torneo.hole_count, formato: torneo.formato, modo: torneo.modo })
    && torneoAceptaScores(torneo.status)
}

/**
 * La forma de una copa de 9 con neto en vivo: 9 hoyos, bola compartida (scramble, foursome: un hándicap por pareja)
 * y neto al total (`netoSeAplicaAlTotal`). FUENTE ÚNICA de esa forma: la usan `netoEnVivoRestaElHcpCompleto` (con el
 * torneo) y la vista en vivo de la ronda para decidir si vale la pena leer el torneo de la tarjeta.
 */
export function rondaConFormaDeCopa(r: { hoyos: number | null | undefined; formato: string | null | undefined; modo: string | null | undefined }): boolean {
  return r.hoyos === 9 && isSharedBallFormat(r.formato) && netoSeAplicaAlTotal(r.formato, r.modo)
}

/**
 * El torneo de una TARJETA (ronda libre de un grupo de torneo): lo que leen el scorer (`fetchTorneoDeLaTarjeta`) y la
 * vista en vivo de la ronda (`fetchTorneoParaNetoDeLaRonda`). Campos ausentes = no se sabe (copia local anterior, lectura caída).
 */
export interface TorneoDeLaTarjetaParaNeto {
  /** Formato real del torneo (`formatoRealDelTorneo`). */
  formato?: string | null
  /** `tournaments.status`. */
  estado?: string | null
  /** `tournaments.hole_count`. */
  hoyos?: number | null
}

/**
 * `netoEnVivoRestaElHcpCompleto` para una tarjeta: sin torneo (ronda libre) no aplica. El modo es el de la tarjeta.
 * Lo usan la tarjeta del scorer y la vista en vivo de la ronda, para decir el mismo neto que la tabla del torneo.
 */
export function netoEnVivoDeLaTarjeta(torneo: TorneoDeLaTarjetaParaNeto | null | undefined, modo: string | null | undefined): boolean {
  return !!torneo && netoEnVivoRestaElHcpCompleto({ hole_count: torneo.hoyos, formato: torneo.formato, modo, status: torneo.estado })
}

/**
 * ¿Una tarjeta de copa de 9 cuyo estado todavía no dice «en juego»? Sin estado (copia local anterior) o sin empezar
 * (la tarjeta se abrió en el instante entre crearla e iniciar el torneo). Mientras tanto el scorer relee la tarjeta
 * para enterarse de que el torneo empezó; una vez en juego, el neto en vivo ya no depende de otra relectura (al
 * cierre las tarjetas están terminadas y el neto es el mismo).
 */
export function estadoDeLaCopaPorConfirmar(torneo: TorneoDeLaTarjetaParaNeto | null | undefined, modo: string | null | undefined): boolean {
  if (!torneo) return false
  // Sin hoyos (copia local anterior) se asume la copa de 9: los releerá la misma relectura.
  if (!rondaConFormaDeCopa({ hoyos: torneo.hoyos ?? 9, formato: torneo.formato, modo })) return false
  return torneo.estado == null || torneoSinEmpezar(torneo.estado)
}

/** Lo que trae el resultado de un motor de bola compartida (`calcularScramble`, `calcularFoursome`). */
export interface ResultadoParaNetoEnVivo {
  totalGross: number
  totalNeto: number
  overUnderGross: number
  overUnderNeto: number
  holesPlayed: number
  /** Los hoyos de la vuelta, jugados o no, con los golpes que el motor le da a la pareja en cada uno. */
  holes: ReadonlyArray<{ strokesRecibidos: number }>
}

/** Golpes de la pareja en la vuelta: los que el motor reparte en todos sus hoyos (el `handicap_equipo_juego`). */
function golpesDeLaVuelta(r: ResultadoParaNetoEnVivo): number {
  return r.holes.reduce((s, h) => s + h.strokesRecibidos, 0)
}

/**
 * Golpes que la pareja recibió en los hoyos YA jugados, con el reparto por SI del motor (`strokesRecibidos`). Jugado =
 * con bruto: el motor (`calcularScramble`, `calcularFoursome`) deja `gross: null` en los hoyos sin score válido. El
 * bruto vs par menos esto es el neto por SI de lo jugado, con o sin neto en vivo: lo que proyecta el GWI del
 * Padre-Hijo (cada hoyo que falta, en neto), sin contar dos veces los golpes de los hoyos por jugar.
 */
export function golpesJugados(r: { holes: ReadonlyArray<{ strokesRecibidos: number; gross: number | null }> }): number {
  return r.holes.reduce((s, h) => s + (h.gross != null ? h.strokesRecibidos : 0), 0)
}

/**
 * Neto vs par en vivo: gross vs par de los hoyos jugados menos el hándicap completo. null = la pareja no ha jugado
 * ningún hoyo (sin neto). Con la tarjeta terminada devuelve el neto del motor, idéntico al de siempre.
 */
export function netoEnVivo(r: ResultadoParaNetoEnVivo): number | null {
  if (r.holesPlayed <= 0) return null
  if (r.holesPlayed >= r.holes.length) return r.overUnderNeto
  return r.overUnderGross - golpesDeLaVuelta(r)
}

/**
 * El resultado del motor con el neto en vivo en `overUnderNeto` y `totalNeto` (lo que leen la tabla y el orden,
 * `scorePrimarioDeEquipo`). Los hoyos no se tocan: el neto por hoyo y el countback siguen siendo los del motor.
 * Sin hoyos jugados o con la tarjeta terminada devuelve el mismo resultado.
 */
export function conNetoEnVivo<T extends ResultadoParaNetoEnVivo>(r: T): T {
  if (r.holesPlayed <= 0 || r.holesPlayed >= r.holes.length) return r
  const golpes = golpesDeLaVuelta(r)
  return { ...r, totalNeto: r.totalGross - golpes, overUnderNeto: r.overUnderGross - golpes }
}
