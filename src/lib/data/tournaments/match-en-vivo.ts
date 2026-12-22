// src/lib/data/tournaments/match-en-vivo.ts
//
// El match de un grupo en la forma que viaja al en vivo (copa y llave). PURO: sin lectura ni nada de servidor, porque
// también lo usa el ejemplo de crear torneo en el navegador (`datos-de-ejemplo.ts`, `llave-en-vivo.ts`). La lectura del
// match vive en `match-del-grupo.ts`.

import type { HoleResult, MatchHoleDetail } from '@/golf/formats/match-play'
import type { MatchDelGrupo } from './match-del-grupo'

export interface HoyoDelMatchEnVivo {
  numero: number
  par: number
  /** Golpes brutos; null = sin anotar o concedido (lo dice `resultado`). */
  golpesA: number | null
  golpesB: number | null
  /** Golpes de ventaja que recibe cada uno en el hoyo (los del motor, LB-2). */
  recibeA: number
  recibeB: number
  resultado: HoleResult
  /** Estado del match tras el hoyo: + = A arriba, − = B arriba. */
  estado: number
  /** El match ya estaba decidido antes de este hoyo (no se jugó). */
  trasElCierre: boolean
}

/** Los hoyos del motor (`calcularMatchPlay`) en la forma del en vivo: los golpes recibidos van tal cual (pueden ser 2). */
export function hoyosDelMatchEnVivo(holes: readonly MatchHoleDetail[]): HoyoDelMatchEnVivo[] {
  return holes.map((h) => ({
    numero: h.numero,
    par: h.par,
    golpesA: h.grossA,
    golpesB: h.grossB,
    recibeA: h.strokesA,
    recibeB: h.strokesB,
    resultado: h.result,
    estado: h.matchState,
    trasElCierre: h.afterMatchEnd,
  }))
}

/**
 * Los jugadores del match EN EL ORDEN DE LA TARJETA (`a` = primera fila del `MatchResult`, que no tiene por qué ser
 * el lado A del cruce). Lanza si la tarjeta no es un par enlazado a los dos jugadores del cruce: una llave no avanza
 * con una tarjeta que no calza.
 */
export function jugadoresEnOrdenDeLaTarjeta(
  match: Pick<MatchDelGrupo, 'esMatch' | 'a' | 'b'>,
  cruce: { a: string | null; b: string | null },
): { a: string; b: string } {
  const a = match.esMatch ? match.a?.playerId : undefined
  const b = match.esMatch ? match.b?.playerId : undefined
  if (!a || !b || a === b || ![a, b].includes(cruce.a ?? '') || ![a, b].includes(cruce.b ?? '')) {
    throw new Error('la tarjeta del cruce no calza con sus dos jugadores')
  }
  return { a, b }
}
