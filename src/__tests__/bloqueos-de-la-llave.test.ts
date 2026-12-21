/**
 * Bloqueos para ENCENDER las llaves de match play (PR 7 del plan docs/superpowers/plans/2026-12-19-llaves-match-play.md,
 * «Anotado en la revisión del PR 4a», punto 1). Con `LLAVES_DE_MATCH_PLAY_VISIBLES` apagado estos tests se saltan; el
 * PR que lo encienda los corre y fallan hasta que lo anotado esté resuelto. No se borran para encender: se resuelve
 * lo que piden (o se reescriben si el arreglo eligió otra API, con el mismo comportamiento).
 */
import { describe, expect, it } from 'vitest'
import { LLAVES_DE_MATCH_PLAY_VISIBLES } from '@/lib/draft/modos-de-match-play'
import { calcularMatchPlay } from '@/golf/formats/match-play'
import { hoyosQueNoSeRellenan } from '@/golf/ronda-libre/hoyos-sin-rellenar'

const hoyos = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
const ordenHoyos = hoyos.map((h) => h.numero)
const scoresHasta = (n: number, golpes: number) => Object.fromEntries(ordenHoyos.slice(0, n).map((h) => [String(h), golpes]))

describe('bloqueos para encender las llaves', () => {
  // El scorer de grupo, al cerrar, rellena con par los hoyos sin jugar de un match que NO terminó: con golpes de
  // ventaja, los hoyos rellenados los gana el que recibe, la tarjeta cerrada da un ganador y la reconciliación lo
  // avanzaría solo. En un cruce de llave, un match sin terminar no se rellena: queda sin terminar y lo decide el
  // comité (con la decisión de producto del aviso «se marcan como par» en ese caso, y el reintento del aviso).
  it.skipIf(!LLAVES_DE_MATCH_PLAY_VISIBLES)('el scorer no rellena con par un cruce de llave sin terminar', () => {
    // Abandonado en el 10, 1 UP para A: nada está decidido.
    const scores = { a: scoresHasta(10, 4), b: { ...scoresHasta(9, 4), '10': 5 } }
    const matchResult = calcularMatchPlay(scores.a, scores.b, hoyos, { courseHandicapA: 0, courseHandicapB: 6, totalHoles: 18 })
    expect(matchResult.isFinished).toBe(false)
    // Variable (no literal): el arreglo agrega cómo sabe el scorer que la tarjeta es de un cruce.
    const entrada = { matchResult, jugadores: [{ id: 'a' }, { id: 'b' }], jugadorId: 'a', scores, ordenHoyos, esCruceDeLlave: true }
    expect(hoyosQueNoSeRellenan(entrada)).toEqual(ordenHoyos.slice(10))
  })
})
