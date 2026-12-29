// Copa de 9 hoyos (Padre-Hijo): la tarjeta de la pareja en el scorer resta cada golpe recién al jugar el hoyo donde lo
// recibe, por SI (Juanjo, 28-dic-2026). Que sea el mismo número del tablero, la vista de la ronda y el push lo fija
// `neto-en-vivo-mismo-numero.test.tsx`.
import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useGrupoScoreboard } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useGrupoScoreboard'
import type { HoleData, Jugador } from '@/types/ronda'

const orden = [10, 11, 12, 13, 14, 15, 16, 17, 18]
const parMap = Object.fromEntries(orden.map(h => [h, 4]))
// SI de la vuelta con el 18 como el más difícil: con 6 golpes la pareja recibe en 13-18, así que en 10-15 el motor
// le reparte solo 3 (13, 14, 15): neto −1, no −4.
const siInvertido: Record<number, HoleData> = Object.fromEntries(orden.map((h, i) => [h, { numero: h, par: 4, stroke_index: (9 - i) * 2, yardaje: null }]))
const jugadores = [] as unknown as Jugador[]
const tarjetaDe = (gross: number[]) => Object.fromEntries(gross.map((g, i) => [String(10 + i), g]))
// P6: hándicap de juego 6 en los nueve que se juegan.
const equipo = (gross: number[]) => [{ id: 'p6', nombre: 'P6', handicap_equipo: 12, handicap_equipo_juego: 6, scores: tarjetaDe(gross) }]

const montar = (gross: number[]) => renderHook(() => useGrupoScoreboard({
  ronda: { holes: 9, modo_juego: 'neto', formato_juego: 'scramble' } as never,
  jugadores, scores: {}, parMap, holeDataMap: siInvertido, playerHcp: {}, equipos: equipo(gross), ordenHoyos: orden,
  currentHole: 10 + gross.length, isLastHole: false, matchResult: null,
})).result.current.totalesDeEquipo('p6')

const seisHoyos = [5, 4, 5, 4, 4, 4] // gross +2

describe('useGrupoScoreboard — neto en vivo de la copa de 9', () => {
  it('a mitad de vuelta: resta 3 de los 6 golpes, los de los hoyos jugados (neto −1)', () => {
    const t = montar(seisHoyos)
    expect(t?.overUnderGross).toBe(2)
    expect(t?.overUnderNeto).toBe(-1)
    // Los golpes de toda la vuelta siguen siendo 6.
    expect(Object.values(t?.golpesPorHoyo ?? {}).reduce((s, g) => s + g, 0)).toBe(6)
  })

  it('tarjeta terminada: resta los 6', () => {
    const nueve = [...seisHoyos, 4, 3, 4]
    expect(montar(nueve)?.overUnderNeto).toBe(1 - 6)
  })

  it('sin hoyos jugados: nada que restar', () => {
    expect(montar([])?.overUnderNeto).toBe(0)
    expect(montar([])?.holesPlayed).toBe(0)
  })
})

