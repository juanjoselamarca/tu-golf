/**
 * src/golf/formats/copa-match-play.ts
 *
 * Marcador de una copa por equipos estilo Ryder: N matches de match play entre el
 * lado A y el lado B. Cada match vale 1 punto: ganarlo da 1, empatarlo (AS al final)
 * da ½ a cada lado.
 *
 * - Oficial: solo matches cerrados (`MatchResult.isFinished`) o adjudicados por el
 *   comité (WD, walkover). La adjudicación manda sobre los scores.
 * - Proyectado: oficial + cómo va cada match en juego ("si terminara ahora"): el que
 *   va arriba suma 1, AS suma ½ a cada lado. Un match sin empezar no suma.
 * - Decidida: solo con puntos oficiales. Un lado llegó a `puntosParaGanar`
 *   (mitad + ½), o todos los matches cerraron empatados en puntos.
 *
 * No reimplementa match play: lee el `MatchResult` de `calcularMatchPlay`
 * (`isFinished`, `winner`, `state`, `holesPlayed`). No es un formato de juego del
 * registry: suma matches que ya se juegan como match play.
 */

import type { MatchResult } from './match-play'

export type LadoDeCopa = 'A' | 'B'

export interface MatchDeCopa {
  id: string
  /** Lado de la copa al que pertenece el jugador (o pareja) A del `MatchResult`. */
  ladoDeA: LadoDeCopa
  /** `calcularMatchPlay` del match; null = sin empezar (aún no hay tarjeta). */
  resultado: MatchResult | null
  /** Resultado que fija el comité (WD, walkover). Manda sobre `resultado`. */
  adjudicado?: LadoDeCopa | 'empate' | null
}

export type EstadoMatchDeCopa = 'cerrado' | 'en_juego' | 'sin_empezar'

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
  enJuego: number
  sinEmpezar: number
  /** Mitad de los puntos en disputa + ½ (6 matches → 3½). */
  puntosParaGanar: number
  decidida: LadoDeCopa | 'empate' | null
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
  if (resultado == null || (!resultado.isFinished && resultado.holesPlayed === 0)) {
    return { estado: 'sin_empezar', puntos: { A: 0, B: 0 } }
  }
  if (resultado.isFinished) {
    const ganador = resultado.winner == null ? 'empate' : resultado.winner === 'a' ? ladoDeA : otroLado(ladoDeA)
    return { estado: 'cerrado', puntos: repartir(ganador) }
  }
  const va = resultado.state === 0 ? 'empate' : resultado.state > 0 ? ladoDeA : otroLado(ladoDeA)
  return { estado: 'en_juego', puntos: repartir(va) }
}

export function calcularCopaMatchPlay(matches: readonly MatchDeCopa[]): MarcadorDeCopa {
  const oficial: Record<LadoDeCopa, number> = { A: 0, B: 0 }
  const proyectado: Record<LadoDeCopa, number> = { A: 0, B: 0 }
  let cerrados = 0
  let enJuego = 0
  let sinEmpezar = 0

  for (const match of matches) {
    const { estado, puntos } = puntosDeMatchDeCopa(match)
    if (estado === 'cerrado') {
      cerrados++
      oficial.A += puntos.A
      oficial.B += puntos.B
    } else if (estado === 'en_juego') {
      enJuego++
    } else {
      sinEmpezar++
    }
    proyectado.A += puntos.A
    proyectado.B += puntos.B
  }

  const puntosParaGanar = matches.length / 2 + 0.5
  const decidida: MarcadorDeCopa['decidida'] =
    matches.length === 0 ? null
      : oficial.A >= puntosParaGanar ? 'A'
        : oficial.B >= puntosParaGanar ? 'B'
          : cerrados === matches.length ? 'empate'
            : null

  return { oficial, proyectado, cerrados, enJuego, sinEmpezar, puntosParaGanar, decidida }
}
