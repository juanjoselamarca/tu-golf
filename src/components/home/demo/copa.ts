// La copa por equipos de la portada, a 9 hoyos: se cierra un match, después el que la decide. Cada marcador, los puntos y
// quién gana salen del motor con las dos tarjetas de cada match (igual que `copaDeEjemplo`). Puro.
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import { calcularMatchPlay } from '@/golf/formats/match-play'
import { calcularCopaMatchPlay, marcadorDelMatch, puntosDeMatchDeCopa, type MatchDeCopa } from '@/golf/formats/copa-match-play'
import { hoyosDelMatchEnVivo } from '@/lib/data/tournaments/match-en-vivo'
import { HOYOS } from './partida'

const HOYOS_DE_LA_COPA = 9
export type FaseDeLaCopa = 0 | 1 | 2

type Jugador = [nombre: string, golpes: number[]]
/** `jugados`: cuántos hoyos lleva el match en cada fase. En gross: el match play neto es Pro y la portada muestra lo gratis. */
interface Duelo { a: Jugador; b: Jugador; jugados: [number, number, number] }
const DUELOS: readonly Duelo[] = [
  { a: ['Rory Sepúlveda', [4, 5, 2, 6, 5, 3, 4]], b: ['Tiger Muñoz', [5, 5, 3, 5, 5, 4, 5]], jugados: [6, 7, 7] },
  { a: ['Scottie Pérez', [4, 4, 3, 5, 4, 3, 4, 5, 5]], b: ['Seve Fernández', [4, 5, 3, 5, 4, 3, 4, 4, 6]], jugados: [9, 9, 9] },
  { a: ['Bryson Soto', [5, 6, 3, 6, 6, 4, 5, 5]], b: ['Jack González', [4, 5, 3, 6, 6, 5, 5, 4]], jugados: [8, 8, 8] },
  { a: ['Jordan Tapia', [4, 4, 4, 5, 5, 3, 4, 5, 5]], b: ['Phil Rojas', [4, 5, 3, 5, 5, 3, 5, 5, 5]], jugados: [8, 8, 9] },
]

export function copaDeLaPortada(fase: FaseDeLaCopa, equipos: readonly [string, string]): CopaEnVivo {
  const deCopa: MatchDeCopa[] = []
  const matches = DUELOS.map(({ a, b, jugados }, i): MatchEnVivo => {
    const id = `copa-${i + 1}`
    const golpes = (g: number[]) => Object.fromEntries(g.slice(0, jugados[fase]).map((x, h) => [String(h + 1), x]))
    const r = calcularMatchPlay(golpes(a[1]), golpes(b[1]), HOYOS.slice(0, HOYOS_DE_LA_COPA), {
      courseHandicapA: 0, courseHandicapB: 0, totalHoles: HOYOS_DE_LA_COPA, modo: 'gross',
    })
    const m: MatchDeCopa = { id, ladoDeA: 'A', resultado: r, tarjetaCerrada: r.isFinished }
    deCopa.push(m)
    return {
      id, grupo: `Match ${i + 1}`, a: { nombre: a[0], lado: 'A' }, b: { nombre: b[0], lado: 'B' },
      estado: puntosDeMatchDeCopa(m).estado, ...marcadorDelMatch(r), jugados: r.holesPlayed, hoyos: hoyosDelMatchEnVivo(r.holes), valor: 1,
    }
  })
  return {
    lados: { A: { id: 'copa-a', nombre: equipos[0] }, B: { id: 'copa-b', nombre: equipos[1] } },
    marcador: calcularCopaMatchPlay(deCopa), sinMarcador: [], matches,
  }
}
