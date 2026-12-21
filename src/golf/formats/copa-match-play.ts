/**
 * src/golf/formats/copa-match-play.ts
 *
 * Marcador de una copa por equipos estilo Ryder: N matches de match play entre el
 * lado A y el lado B. Cada match vale `valor` puntos (1, 2 o 3; por defecto 1, decisión
 * de producto 01-dic): ganarlo da `valor`, empatarlo (AS al final) da `valor`/2 a cada lado.
 * Con todos los matches a 1 el marcador es idéntico al de antes del valor.
 *
 * - Oficial: solo matches cerrados (`MatchResult.isFinished` con la tarjeta cerrada) o
 *   adjudicados por el comité (WD, walkover). La adjudicación manda sobre los scores.
 * - Por cerrar (LB-9): el match terminó en los scores pero su tarjeta sigue abierta. Es
 *   "virtual": un golpe mal tipeado todavía puede cambiarlo, así que suma al proyectado
 *   y a `virtual`, nunca al oficial ni a `decidida`.
 * - Sin terminar: la tarjeta se cerró con el match todavía abierto en los scores (nadie
 *   concedió los hoyos que faltaban). No suma a nada ni se proyecta: ya no se va a jugar y
 *   el resultado lo fija el comité (`adjudicado`).
 * - Proyectado: oficial + cómo va cada match en juego ("si terminara ahora"): el que
 *   va arriba suma su valor, AS suma la mitad a cada lado. Un match sin empezar no suma.
 * - Decidida: solo con puntos oficiales. Un lado llegó a `puntosParaGanar`
 *   (mitad de los puntos en juego + ½), o todos los matches cerraron empatados en puntos.
 *
 * No reimplementa match play: lee el `MatchResult` de `calcularMatchPlay`
 * (`isFinished`, `winner`, `state`, `holesPlayed`). No es un formato de juego del
 * registry: suma matches que ya se juegan como match play.
 */

import { displayDesdeJugador, type MatchResult } from './match-play'

export type LadoDeCopa = 'A' | 'B'

export interface MatchDeCopa {
  id: string
  /** Lado de la copa al que pertenece el jugador (o pareja) A del `MatchResult`. */
  ladoDeA: LadoDeCopa
  /** `calcularMatchPlay` del match; null = sin empezar (aún no hay tarjeta). */
  resultado: MatchResult | null
  /** Resultado que fija el comité (WD, walkover). Manda sobre `resultado`. */
  adjudicado?: LadoDeCopa | 'empate' | null
  /**
   * La tarjeta del match está cerrada (la ronda se finalizó). `false` = un match terminado
   * queda "por cerrar" (virtual). Sin el dato (undefined) se toma como cerrada.
   */
  tarjetaCerrada?: boolean
  /** Puntos que vale el match (`VALORES_DE_MATCH`). Sin el dato, o fuera de rango, vale 1. */
  valor?: number
}

/** Lo que puede valer un match de la copa. FUENTE ÚNICA (la columna `tournament_groups.valor_en_copa` tiene el mismo CHECK). */
export const VALORES_DE_MATCH = [1, 2, 3] as const
export type ValorDeMatch = (typeof VALORES_DE_MATCH)[number]
export const VALOR_DE_MATCH_POR_DEFECTO: ValorDeMatch = 1

/** El valor de un match leído de cualquier fuente: lo que no es 1, 2 o 3 vale 1. */
export function valorDeMatch(valor: unknown): ValorDeMatch {
  return (VALORES_DE_MATCH as readonly unknown[]).includes(valor) ? (valor as ValorDeMatch) : VALOR_DE_MATCH_POR_DEFECTO
}

/**
 * La copa tiene puntaje personalizado: algún match vale distinto de 1. FUENTE ÚNICA de cuándo se muestra el valor
 * (vistas, texto compartido) y del estado del interruptor del organizador: con todo a 1, la copa se ve exactamente
 * como antes. El capitán es de cada equipo (`categories.capitan_player_id`), no del match: no cuenta acá.
 */
export function copaConPuntajePersonalizado(matches: ReadonlyArray<{ valor?: number | null }>): boolean {
  return matches.some((m) => valorDeMatch(m.valor) !== VALOR_DE_MATCH_POR_DEFECTO)
}

/** Puntos en juego de la copa: la suma de lo que vale cada match. */
export function puntosEnJuegoDeLaCopa(matches: ReadonlyArray<{ valor?: number | null }>): number {
  return matches.reduce((total, m) => total + valorDeMatch(m.valor), 0)
}

/** Puntos con que se gana una copa de `puntosEnJuego`: la mitad + ½ (6 → 3½, 7 → 4, 8 → 4½). */
export function puntosParaGanarLaCopa(puntosEnJuego: number): number {
  return puntosEnJuego / 2 + 0.5
}

export type EstadoMatchDeCopa = 'cerrado' | 'por_cerrar' | 'en_juego' | 'sin_empezar' | 'sin_terminar'

/**
 * ¿El match ya terminó? Decidido (4&3, 1 UP, empate a 9), con la tarjeta cerrada o por cerrar. FUENTE ÚNICA de
 * «terminado» en la copa: el texto de la fila («gana» / «Empate») y el progreso del en vivo (un 4&3 juega 6 hoyos y
 * igual terminó su ronda).
 */
export function matchDeCopaTerminado(estado: EstadoMatchDeCopa): boolean {
  return estado === 'cerrado' || estado === 'por_cerrar'
}

export interface PuntosDeMatchDeCopa {
  estado: EstadoMatchDeCopa
  /** Puntos de este match para cada lado: oficiales si está cerrado, proyectados si va en juego. */
  puntos: Record<LadoDeCopa, number>
}

export interface MarcadorDeCopa {
  oficial: Record<LadoDeCopa, number>
  proyectado: Record<LadoDeCopa, number>
  /** Cerrados o adjudicados. */
  cerrados: number
  /** Terminados en los scores con la tarjeta abierta: virtuales. */
  porCerrar: number
  enJuego: number
  sinEmpezar: number
  /** Tarjeta cerrada con el match sin terminar: espera la adjudicación del comité. */
  sinTerminar: number
  /** Suma de lo que vale cada match (6 matches a 1 → 6). */
  puntosEnJuego: number
  /** Mitad de los puntos en juego + ½ (6 → 3½; con un match a 2, 7 → 4). */
  puntosParaGanar: number
  decidida: LadoDeCopa | 'empate' | null
  /**
   * Lo que quedaría decidido si se cerraran las tarjetas de los matches ya terminados
   * (oficial + por cerrar). Solo cuando `decidida` es null: la vista lo muestra "virtual".
   */
  virtual: LadoDeCopa | 'empate' | null
}

const otroLado = (lado: LadoDeCopa): LadoDeCopa => (lado === 'A' ? 'B' : 'A')

function repartir(ganador: LadoDeCopa | 'empate', valor: number): Record<LadoDeCopa, number> {
  if (ganador === 'empate') return { A: valor / 2, B: valor / 2 }
  return ganador === 'A' ? { A: valor, B: 0 } : { A: 0, B: valor }
}

/** Lo que se lleva cada lado si el match termina empatado: la mitad de lo que vale (½, 1 o 1½). */
export function puntosPorEmpate(valor: unknown): number {
  return repartir('empate', valorDeMatch(valor)).A
}

/** Estado de un match de match play leído del motor, sin adjudicación ni lados de copa. */
export interface EstadoDelMatch {
  estado: EstadoMatchDeCopa
  /**
   * Cerrado o por cerrar: quién lo ganó en la tarjeta ('a' / 'b' = primera / segunda fila del `MatchResult`;
   * 'empate' = AS al último hoyo). En juego: quién va arriba ('empate' = AS). Sin empezar o sin terminar: null.
   */
  arriba: 'a' | 'b' | 'empate' | null
}

/**
 * Estado de un match desde su `MatchResult` y su tarjeta. FUENTE ÚNICA de «terminado / por cerrar / sin terminar»
 * para la copa (`puntosDeMatchDeCopa`) y la llave (`ganadorDelMatchJugado`).
 * - `tarjetaCerrada === true` con el match sin terminar → 'sin_terminar' (lo adjudica el comité).
 * - Terminado con `tarjetaCerrada === false` → 'por_cerrar' (virtual); sin el dato (undefined) se toma como cerrada.
 */
export function estadoDelMatch(resultado: MatchResult | null, tarjetaCerrada?: boolean): EstadoDelMatch {
  if (resultado != null && !resultado.isFinished && tarjetaCerrada === true) return { estado: 'sin_terminar', arriba: null }
  if (resultado == null || (!resultado.isFinished && resultado.holesPlayed === 0)) return { estado: 'sin_empezar', arriba: null }
  if (resultado.isFinished) {
    return { estado: tarjetaCerrada === false ? 'por_cerrar' : 'cerrado', arriba: resultado.winner ?? 'empate' }
  }
  return { estado: 'en_juego', arriba: resultado.state === 0 ? 'empate' : resultado.state > 0 ? 'a' : 'b' }
}

/** Estado de un match dentro de la copa y los puntos que aporta a cada lado. */
export function puntosDeMatchDeCopa(match: MatchDeCopa): PuntosDeMatchDeCopa {
  const { ladoDeA, adjudicado } = match
  const valor = valorDeMatch(match.valor ?? VALOR_DE_MATCH_POR_DEFECTO)
  if (adjudicado != null) return { estado: 'cerrado', puntos: repartir(adjudicado, valor) }
  const { estado, arriba } = estadoDelMatch(match.resultado, match.tarjetaCerrada)
  if (arriba == null) return { estado, puntos: { A: 0, B: 0 } }
  const lado = arriba === 'empate' ? 'empate' : arriba === 'a' ? ladoDeA : otroLado(ladoDeA)
  return { estado, puntos: repartir(lado, valor) }
}

export function calcularCopaMatchPlay(matches: readonly MatchDeCopa[]): MarcadorDeCopa {
  const oficial: Record<LadoDeCopa, number> = { A: 0, B: 0 }
  const proyectado: Record<LadoDeCopa, number> = { A: 0, B: 0 }
  const terminado: Record<LadoDeCopa, number> = { A: 0, B: 0 }
  let cerrados = 0
  let porCerrar = 0
  let enJuego = 0
  let sinEmpezar = 0
  let sinTerminar = 0

  for (const match of matches) {
    const { estado, puntos } = puntosDeMatchDeCopa(match)
    if (estado === 'cerrado') {
      cerrados++
      oficial.A += puntos.A
      oficial.B += puntos.B
    } else if (estado === 'por_cerrar') {
      porCerrar++
    } else if (estado === 'en_juego') {
      enJuego++
    } else if (estado === 'sin_terminar') {
      sinTerminar++
    } else {
      sinEmpezar++
    }
    proyectado.A += puntos.A
    proyectado.B += puntos.B
    if (matchDeCopaTerminado(estado)) {
      terminado.A += puntos.A
      terminado.B += puntos.B
    }
  }

  const puntosEnJuego = puntosEnJuegoDeLaCopa(matches)
  const puntosParaGanar = puntosParaGanarLaCopa(puntosEnJuego)
  const decidir = (puntos: Record<LadoDeCopa, number>, terminados: number): MarcadorDeCopa['decidida'] =>
    matches.length === 0 ? null
      : puntos.A >= puntosParaGanar ? 'A'
        : puntos.B >= puntosParaGanar ? 'B'
          : terminados === matches.length ? 'empate'
            : null
  const decidida = decidir(oficial, cerrados)
  const virtual = decidida == null ? decidir(terminado, cerrados + porCerrar) : null

  return { oficial, proyectado, cerrados, porCerrar, enJuego, sinEmpezar, sinTerminar, puntosEnJuego, puntosParaGanar, decidida, virtual }
}

/** Un match igualado: «AS» (all square). Jerga de golf: nunca se traduce («Iguales»), en ninguna pantalla. */
export const MATCH_IGUALADO = 'AS'

/** Marcador corto del match y quién lidera (sin perspectiva: A = primer jugador de la tarjeta). */
export function marcadorDelMatch(r: MatchResult | null): { marcador: string; lider: 'a' | 'b' | null } {
  if (!r || (!r.isFinished && r.holesPlayed === 0)) return { marcador: '', lider: null }
  if (r.isFinished) return r.winner == null ? { marcador: MATCH_IGUALADO, lider: null } : { marcador: r.display, lider: r.winner }
  return { marcador: displayDesdeJugador(Math.abs(r.state), 'a'), lider: r.state > 0 ? 'a' : r.state < 0 ? 'b' : null }
}
