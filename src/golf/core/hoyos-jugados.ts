/**
 * src/golf/core/hoyos-jugados.ts
 *
 * FUENTE ÚNICA de "¿qué hoyos se juegan en esta ronda, y en qué orden?".
 *
 * Por qué existe
 * --------------
 * El motor y las pantallas de ronda libre asumían que una ronda de N hoyos son
 * los hoyos 1..N (`for (let h = 1; h <= holes; h++)`). Una ronda de 9 que parte
 * en el 10 guarda sus scores con las claves 10..18, así que todo lo que miraba
 * 1..9 veía una tarjeta vacía: leaderboard y En Vivo en 0, el neto repartía los
 * golpes en hoyos que no se jugaron y, al finalizar, el relleno "hoyos sin
 * marcar → par" pisaba los hoyos 1..9 con par y el historial guardaba nueve
 * pares en vez de la ronda real.
 *
 * Quien necesite recorrer los hoyos de una ronda recorre `hoyosDeLaRonda(...)`.
 * Las funciones del motor que aceptan `hoyos?` usan 1..N sólo cuando no se les
 * pasa (compatibilidad con torneos, que siempre juegan desde el 1).
 */

/**
 * Hoyos jugados, en el orden en que se juegan. hoyoInicio=4, holes=18 →
 * [4,5,...,18,1,2,3].
 *
 * El wrap circular es sobre el TAMAÑO DE LA CANCHA (`courseHoles`, default 18), no
 * sobre la cantidad de hoyos jugados. Confundir ambos rompía el Back 9: `(10, 9)`
 * con módulo 9 colapsaba a [1..9] (jugaba el front en vez del back). Con módulo 18:
 * front `(1,9)`→[1..9], back `(10,9)`→[10..18], shotgun 18h `(10,18)`→[10..18,1..9].
 *
 * Por qué el default 18 es seguro hoy: una ronda con `holes=9` sólo se crea en cancha
 * single-loop (el selector multi-loop sólo ofrece combos de 2 loops → siempre 18h), y
 * ahí el shotgun está deshabilitado, así que `hoyoInicio ∈ {1, 10}` sobre una cancha de
 * 18. Si algún día se juega una cancha de ≤9 hoyos con shotgun (start > 9), el caller
 * DEBE pasar el `courseHoles` real, o el wrap generaría hoyos inexistentes.
 */
export function hoyosDeLaRonda(
  hoyoInicio: number | null | undefined,
  totalHoles: number,
  courseHoles = 18,
): number[] {
  const inicio = hoyoInicio != null && Number.isInteger(hoyoInicio) && hoyoInicio >= 1 ? hoyoInicio : 1
  const orden: number[] = []
  for (let i = 0; i < totalHoles; i++) {
    orden.push(((inicio - 1 + i) % courseHoles) + 1)
  }
  return orden
}

/**
 * Los hoyos de una RONDA guardada (`hoyo_inicio`, `holes`), en orden de juego: `hoyosDeLaRonda` sobre una cancha de
 * 18, o de `holes` si son más (27 en un 27 h: con 18 los hoyos 19-27 serían 1-9 otra vez). Con `holes ≤ 18` es idéntico
 * a lo que recorren el scorer y los consumidores del siMap (`hoyosDeLaRonda` con cancha 18); en 27 h ellos aún envuelven
 * en 18. La capa de datos lo usa para rankear el SI sobre los mismos hoyos que la Timba.
 */
export function hoyosJugadosDeLaRonda(hoyoInicio: number | null | undefined, holes: number): number[] {
  return hoyosDeLaRonda(hoyoInicio, holes, Math.max(18, holes))
}

/** 1..N — los hoyos de una ronda que parte en el 1. Default de las funciones con `hoyos?`. */
export function hoyosDesdeElUno(totalHoles: number): number[] {
  return Array.from({ length: Math.max(0, Math.trunc(totalHoles) || 0) }, (_, i) => i + 1)
}

/**
 * Hoyos de la ronda ordenados por NÚMERO, para pintar una tarjeta: un 18h que sale del
 * 10 muestra 1-9 arriba y 10-18 abajo, como la tarjeta física. El cálculo usa el orden
 * de juego (`hoyosDeLaRonda`); esto es sólo presentación.
 */
export function hoyosPorNumero(hoyos: readonly number[]): number[] {
  return [...hoyos].sort((a, b) => a - b)
}

/** Rótulo de una mitad de la tarjeta: "IN" si todos sus hoyos son de la vuelta (10-18), si no "OUT". */
export function etiquetaDeMitad(hoyos: readonly number[]): 'OUT' | 'IN' {
  return hoyos.length > 0 && hoyos.every(h => h >= 10) ? 'IN' : 'OUT'
}

/** ¿Qué mitad de la cancha es una ronda de 9? Decide qué rating de 9 hoyos aplica. */
export type MitadDeLaCancha = 'front' | 'back'

/**
 * Mitad de la cancha que se jugó, o `null` si la ronda no es de exactamente 9
 * hoyos de una misma mitad (18 hoyos, o 9 que cruzan del 18 al 1 en shotgun).
 */
export function mitadJugada(hoyos: readonly number[]): MitadDeLaCancha | null {
  if (hoyos.length !== 9) return null
  if (hoyos.every(h => h >= 1 && h <= 9)) return 'front'
  if (hoyos.every(h => h >= 10 && h <= 18)) return 'back'
  return null
}

/**
 * FUENTE ÚNICA de «qué mitad de la cancha mide una ronda», dado su hoyo de salida y cuántos hoyos tiene: la vuelta si
 * es de 9 hoyos y los 9 son del 10 al 18; la ida en cualquier otro caso (18 hoyos, o 9 que cruzan de mitad, p. ej. una
 * salida en el 5). Ratings de 9 y par de 9 se toman SIEMPRE de esta misma mitad (`primerHoyoDeLaMitad`): si se
 * eligieran por separado, una salida en el 5 medía con el rating de la ida y el par de los hoyos 5-13.
 */
export function mitadQueSeJuega(hoyoInicio: number | null | undefined, holes: number): MitadDeLaCancha {
  if (holes > 9) return 'front'
  return mitadJugada(hoyosDeLaRonda(hoyoInicio, 9)) ?? 'front'
}

/**
 * FUENTE ÚNICA de «¿qué hoyos cuentan en esta tarjeta?», por su número real: los de la tarjeta, salvo que una de más de
 * 9 casillas tenga 9 o menos jugados (una de 18 a la que se le borró la ida): ahí cuentan los jugados, porque el
 * diferencial la trata como de 9. La usan el rating, el tope WHS, la corrección de golpes y los recálculos.
 */
export function hoyosQueCuentan(scores: ReadonlyArray<number | null | undefined>, hoyos?: readonly number[] | null): number[] {
  const deLaTarjeta = numerosDeLasPosiciones(scores.length, hoyos)
  const jugados = hoyosConGolpes(scores, hoyos)
  return deLaTarjeta.length > 9 && jugados.length <= 9 ? jugados : deLaTarjeta
}

/**
 * Mitad que mide una TARJETA guardada o importada: la vuelta si cuentan los nueve del 10 al 18; si no se sabe qué hoyos
 * fueron, la ida (165 tarjetas de 9 viejas no lo guardan).
 */
export function mitadDeLaTarjeta(scores: ReadonlyArray<number | null | undefined> | null | undefined, hoyos: readonly number[] | null | undefined): MitadDeLaCancha {
  return mitadJugada(hoyosQueCuentan(scores ?? [], hoyos)) ?? 'front'
}

/** Primer hoyo de una mitad de la cancha: 1 la ida, 10 la vuelta. */
export function primerHoyoDeLaMitad(mitad: MitadDeLaCancha): 1 | 10 {
  return mitad === 'back' ? 10 : 1
}

/**
 * ¿La tarjeta está completa o es exactamente la ida o la vuelta? Es lo que entra al
 * historial cuando el cierre del torneo cierra una ronda que el jugador no finalizó.
 */
export function esTarjetaCompletaOMitad(hoyosJugados: readonly number[], hoyosDeLaRonda: number): boolean {
  return hoyosJugados.length >= hoyosDeLaRonda || mitadJugada(hoyosJugados) != null
}

/**
 * Números reales de los hoyos con golpes (≥ 1) de una tarjeta posicional. `hoyos` es
 * el número de cada posición (`metadata.hoyos`); si no viene o no calza con la
 * tarjeta, las posiciones son los hoyos 1..N.
 */
export function hoyosConGolpes(
  scores: ReadonlyArray<number | null | undefined>,
  hoyos?: readonly number[] | null,
): number[] {
  return numerosDeLasPosiciones(scores.length, hoyos).filter((_, i) => tieneGolpes(scores[i]))
}

/**
 * FUENTE ÚNICA de «¿este hoyo se jugó?» en una tarjeta posicional: golpes ≥ 1. Un 0 o un
 * null es un hoyo sin jugar (las tarjetas viejas guardan 0), nunca un hole-in-one ni un eagle.
 */
export function tieneGolpes(s: number | null | undefined): s is number {
  return typeof s === 'number' && Number.isFinite(s) && s >= 1
}

/**
 * Número real de cada posición de una tarjeta de `n` hoyos: `metadata.hoyos` si calza con
 * el largo (una de 9 desde el 10 es [10..18]); si no, 1..n.
 */
export function numerosDeLasPosiciones(n: number, hoyos?: readonly number[] | null): number[] {
  return Array.isArray(hoyos) && hoyos.length === n ? [...hoyos] : hoyosDesdeElUno(n)
}

/**
 * El hoyo en que se retoma una tarjeta: el primero sin anotar en orden de juego o, con
 * todo anotado, el último, que es donde está "Finalizar". Antes volvía al primero y una
 * tarjeta llena parecía recién empezada (la ronda R4794T quedó sin cerrar con 18 hoyos).
 */
export function hoyoParaRetomar(orden: readonly number[], estaAnotado: (hoyo: number) => boolean): number {
  return orden.find(h => !estaAnotado(h)) ?? orden[orden.length - 1]
}
