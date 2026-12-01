// ORÁCULO CONGELADO para el test de regresión del valor por match: el motor de la copa TAL COMO ESTABA antes del
// valor por match (main bb01ca3c, src/golf/formats/copa-match-play.ts). No se usa en producción ni se edita: si
// el motor nuevo con todo a 1 deja de coincidir con este, cambió el resultado de una copa de siempre.
// eslint-disable

/**
 * src/golf/formats/copa-match-play.ts
 *
 * Marcador de una copa por equipos estilo Ryder: N matches de match play entre el
 * lado A y el lado B. Cada match vale 1 punto: ganarlo da 1, empatarlo (AS al final)
 * da ½ a cada lado.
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
 *   va arriba suma 1, AS suma ½ a cada lado. Un match sin empezar no suma.
 * - Decidida: solo con puntos oficiales. Un lado llegó a `puntosParaGanar`
 *   (mitad + ½), o todos los matches cerraron empatados en puntos.
 *
 * No reimplementa match play: lee el `MatchResult` de `calcularMatchPlay`
 * (`isFinished`, `winner`, `state`, `holesPlayed`). No es un formato de juego del
 * registry: suma matches que ya se juegan como match play.
 */

import type { MatchResult } from '../match-play'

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
}

export type EstadoMatchDeCopa = 'cerrado' | 'por_cerrar' | 'en_juego' | 'sin_empezar' | 'sin_terminar'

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
  /** Mitad de los puntos en disputa + ½ (6 matches → 3½). */
  puntosParaGanar: number
  decidida: LadoDeCopa | 'empate' | null
  /**
   * Lo que quedaría decidido si se cerraran las tarjetas de los matches ya terminados
   * (oficial + por cerrar). Solo cuando `decidida` es null: la vista lo muestra "virtual".
   */
  virtual: LadoDeCopa | 'empate' | null
}

const otroLado = (lado: LadoDeCopa): LadoDeCopa => (lado === 'A' ? 'B' : 'A')

function repartir(ganador: LadoDeCopa | 'empate'): Record<LadoDeCopa, number> {
  if (ganador === 'empate') return { A: 0.5, B: 0.5 }
  return ganador === 'A' ? { A: 1, B: 0 } : { A: 0, B: 1 }
}

/** Estado de un match dentro de la copa y los puntos que aporta a cada lado. */
export function puntosDeMatchDeCopa(match: MatchDeCopa): PuntosDeMatchDeCopa {
  const { ladoDeA, resultado, adjudicado } = match
  if (adjudicado != null) return { estado: 'cerrado', puntos: repartir(adjudicado) }
  if (resultado != null && !resultado.isFinished && match.tarjetaCerrada === true) {
    return { estado: 'sin_terminar', puntos: { A: 0, B: 0 } }
  }
  if (resultado == null || (!resultado.isFinished && resultado.holesPlayed === 0)) {
    return { estado: 'sin_empezar', puntos: { A: 0, B: 0 } }
  }
  if (resultado.isFinished) {
    const ganador = resultado.winner == null ? 'empate' : resultado.winner === 'a' ? ladoDeA : otroLado(ladoDeA)
    return { estado: match.tarjetaCerrada === false ? 'por_cerrar' : 'cerrado', puntos: repartir(ganador) }
  }
  const va = resultado.state === 0 ? 'empate' : resultado.state > 0 ? ladoDeA : otroLado(ladoDeA)
  return { estado: 'en_juego', puntos: repartir(va) }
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
    if (estado === 'cerrado' || estado === 'por_cerrar') {
      terminado.A += puntos.A
      terminado.B += puntos.B
    }
  }

  const puntosParaGanar = matches.length / 2 + 0.5
  const decidir = (puntos: Record<LadoDeCopa, number>, terminados: number): MarcadorDeCopa['decidida'] =>
    matches.length === 0 ? null
      : puntos.A >= puntosParaGanar ? 'A'
        : puntos.B >= puntosParaGanar ? 'B'
          : terminados === matches.length ? 'empate'
            : null
  const decidida = decidir(oficial, cerrados)
  const virtual = decidida == null ? decidir(terminado, cerrados + porCerrar) : null

  return { oficial, proyectado, cerrados, porCerrar, enJuego, sinEmpezar, sinTerminar, puntosParaGanar, decidida, virtual }
}
