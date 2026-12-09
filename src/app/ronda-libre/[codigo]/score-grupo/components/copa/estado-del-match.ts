import type { MatchResult } from '@/golf/formats/match-play'
import { MATCH_IGUALADO, marcadorDelMatch, type LadoDeCopa } from '@/golf/formats/copa-match-play'
import { apellidosDelMatch } from '@/app/torneo/[slug]/en-vivo/formats/copa-texto'

/** Un jugador del match en el anotador, en el orden de la tarjeta (a = primero, como el motor). */
export interface JugadorDelMatchEnElScorer {
  nombre: string
  /** Lado de la copa (su categoría); null = no se sabe (sin señal en una copia vieja, o la lectura falló). */
  lado: LadoDeCopa | null
}

export interface EstadoDelMatchEnElScorer {
  /** «Junior 1 UP», «AS», «Pérez gana el hoyo · 2 UP». La vista lo pone en mayúsculas. */
  texto: string
  /** Color del texto: el lado del que va arriba o ganó; null = iguales o sin lado conocido. */
  lado: LadoDeCopa | null
}

/**
 * Estado del match en la cabecera de su tarjeta en el anotador de la copa. Entrada: el `matchResult` LOCAL de la
 * tarjeta (`useMatchPlayState` → `matchDeLaRonda`, el mismo cálculo que el en vivo), nunca `/live`: lo que el anotador
 * acaba de tocar se ve al tiro, también sin señal.
 *
 * Quién va arriba se nombra por su equipo («Junior 1 UP»); sin lados conocidos, por su apellido (`apellidosDelMatch`,
 * la misma regla que el leaderboard de la copa). `ganoElHoyoDado`: el hoyo en pantalla lo ganó ese jugador porque el
 * rival se lo dio; se dice primero, con el apellido («Pérez gana el hoyo · 2 UP»).
 */
export function estadoDelMatchEnElScorer(
  match: MatchResult | null,
  lados: Readonly<Record<LadoDeCopa, { nombre: string }>> | null,
  jugadores: readonly [JugadorDelMatchEnElScorer, JugadorDelMatchEnElScorer],
  ganoElHoyoDado?: 'a' | 'b' | null,
): EstadoDelMatchEnElScorer {
  const { marcador, lider } = marcadorDelMatch(match)
  const apellidos = apellidosDelMatch(jugadores[0].nombre, jugadores[1].nombre)
  const de = (x: 'a' | 'b') => jugadores[x === 'a' ? 0 : 1]
  // Por equipo solo si los dos tienen lado y son de lados distintos: dos del mismo lado (dato mal armado) → apellidos.
  const porEquipo = !!lados && !!jugadores[0].lado && !!jugadores[1].lado && jugadores[0].lado !== jugadores[1].lado
  const nombre = (x: 'a' | 'b') => {
    const lado = de(x).lado
    return porEquipo && lado && lados ? lados[lado].nombre : apellidos[x]
  }
  const terminado = match?.isFinished === true
  const lado = lider ? de(lider).lado : null
  if (ganoElHoyoDado) {
    // El marcador es del líder: si no es quien ganó el hoyo, se nombra (por apellido, como el que ganó el hoyo).
    const quien = lider && lider !== ganoElHoyoDado ? `${apellidos[lider]} ` : ''
    const resto = terminado ? (lider ? `${quien}ganó ${marcador}` : 'empate') : lider ? `${quien}${marcador}` : MATCH_IGUALADO
    return { texto: `${apellidos[ganoElHoyoDado]} gana el hoyo · ${resto}`, lado }
  }
  if (terminado) return { texto: lider ? `${nombre(lider)} ganó ${marcador}` : 'Empate', lado }
  return { texto: lider ? `${nombre(lider)} ${marcador}` : MATCH_IGUALADO, lado }
}

/**
 * Quién ganó CON GOLPES el hoyo `hoyo` (neto, el resultado del motor del match): 'a' / 'b' en el orden del motor, o
 * null si van iguales, falta el score de alguno, el hoyo se dio («Gana el hoyo», ese ya se marca en su píldora) o el
 * match terminó antes. Solo lee el motor: la tarjeta marca al ganador del hoyo anotado (simulación LB 9-dic: «Gana el
 * hoyo» no quedaba marcado en ninguno y el anotador no sabía si además tenía que tocarlo).
 */
export function ganadorDelHoyoConGolpes(match: MatchResult | null, hoyo: number): 'a' | 'b' | null {
  const h = match?.holes?.find(x => x.numero === hoyo)
  if (!h || h.afterMatchEnd) return null
  return h.result === 'won_a' ? 'a' : h.result === 'won_b' ? 'b' : null
}

/**
 * Orden de PINTADO de los dos jugadores en la tarjeta del match: siempre el equipo 1 (lado A, Junior) arriba y el
 * equipo 2 (lado B) abajo, como el tablero de la copa, para que el anotador no tenga que releer de qué lado es cada
 * fila al pasar de un match al otro. Sin lado (no es copa, o dato incompleto), el orden de la tarjeta. Solo
 * presentación: el estado del match (`estadoDelMatchEnElScorer`) sigue leyendo a los jugadores en el orden del motor.
 */
export function enOrdenDelTablero<T extends { lado: LadoDeCopa | null }>(jugadores: readonly T[]): T[] {
  const peso = (j: T) => (j.lado === 'B' ? 1 : 0)
  if (jugadores.some(j => j.lado == null)) return [...jugadores]
  return [...jugadores].sort((x, y) => peso(x) - peso(y))
}
