// Copa de 9 hoyos (Padre-Hijo del LB Open): la tarjeta de la pareja en el scorer dice el MISMO neto que la tabla del
// torneo (`netoEnVivoRestaElHcpCompleto` + `conNetoEnVivo`): con el torneo en juego resta el hándicap completo de la
// pareja desde el primer hoyo (Juanjo, 8-dic). Ronda libre, torneo cerrado o de 18: el neto de siempre (por SI).
import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useGrupoScoreboard } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useGrupoScoreboard'
import type { HoleData, Jugador } from '@/types/ronda'

const orden = [10, 11, 12, 13, 14, 15, 16, 17, 18]
const parMap = Object.fromEntries(orden.map(h => [h, 4]))
// SI de la vuelta con el 18 como el más difícil: con 6 golpes la pareja recibe en 13-18, así que en 10-15 el motor
// le reparte solo 3 (13, 14, 15). Separa el neto por SI (−1) del neto con el hándicap completo (−4).
const siInvertido: Record<number, HoleData> = Object.fromEntries(orden.map((h, i) => [h, { numero: h, par: 4, stroke_index: (9 - i) * 2, yardaje: null }]))
const jugadores = [] as unknown as Jugador[]
const tarjetaDe = (gross: number[]) => Object.fromEntries(gross.map((g, i) => [String(10 + i), g]))
// P6: hándicap de juego 6 en los nueve que se juegan.
const equipo = (gross: number[]) => [{ id: 'p6', nombre: 'P6', handicap_equipo: 12, handicap_equipo_juego: 6, scores: tarjetaDe(gross) }]

type Torneo = { formato?: string; estado?: string | null; hoyos?: number | null } | null | undefined

const montar = (gross: number[], torneo: Torneo, opciones: { holes?: number; modo?: string; formato?: string } = {}) => renderHook(() => useGrupoScoreboard({
  ronda: { holes: opciones.holes ?? 9, modo_juego: opciones.modo ?? 'neto', formato_juego: opciones.formato ?? 'scramble' } as never,
  jugadores, scores: {}, parMap, holeDataMap: siInvertido, playerHcp: {}, equipos: equipo(gross), ordenHoyos: orden,
  currentHole: 10 + gross.length, isLastHole: false, matchResult: null, torneo,
})).result.current.totalesDeEquipo('p6')

const copa = { formato: 'scramble', estado: 'in_progress', hoyos: 9 }
const seisHoyos = [5, 4, 5, 4, 4, 4] // gross +2

describe('useGrupoScoreboard — neto en vivo de la copa de 9', () => {
  it('copa en juego: la tarjeta resta los 6 golpes completos (neto −4), como la tabla', () => {
    const t = montar(seisHoyos, copa)
    expect(t?.overUnderGross).toBe(2)
    expect(t?.overUnderNeto).toBe(-4)
    // Los golpes por hoyo (la cuenta del motor) no cambian.
    expect(Object.values(t?.golpesPorHoyo ?? {}).reduce((s, g) => s + g, 0)).toBe(6)
  })

  it('ronda libre, torneo cerrado, de 18, gross o sin datos del torneo: el neto de siempre (por SI, 3 de 6 → −1)', () => {
    expect(montar(seisHoyos, null)?.overUnderNeto).toBe(-1)
    expect(montar(seisHoyos, undefined)?.overUnderNeto).toBe(-1)
    expect(montar(seisHoyos, { ...copa, estado: 'closed' })?.overUnderNeto).toBe(-1)
    expect(montar(seisHoyos, { ...copa, hoyos: 18 })?.overUnderNeto).toBe(-1)
    expect(montar(seisHoyos, { formato: 'scramble' })?.overUnderNeto).toBe(-1) // copia local anterior: sin estado
    expect(montar(seisHoyos, copa, { modo: 'gross' })?.overUnderNeto).toBe(-1)
  })

  it('tarjeta terminada: el neto en vivo es el mismo de siempre', () => {
    const nueve = [...seisHoyos, 4, 3, 4]
    expect(montar(nueve, copa)?.overUnderNeto).toBe(montar(nueve, null)?.overUnderNeto)
    expect(montar(nueve, copa)?.overUnderNeto).toBe(1 - 6)
  })

  it('sin hoyos jugados: nada que restar', () => {
    expect(montar([], copa)?.overUnderNeto).toBe(0)
    expect(montar([], copa)?.holesPlayed).toBe(0)
  })
})

