import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useScoreboardCalc, type ModoJuego, type FormatoJuego } from '@/app/ronda-libre/[codigo]/score/hooks/useScoreboardCalc'
import type { HoleData, Jugador } from '@/types/ronda'
import { matchDeLaRonda } from '@/golf/ronda-libre/match-de-la-ronda'

type RondaInput = Parameters<typeof useScoreboardCalc>[0]['ronda']

const playerJuanjo: Jugador = { id: 'p1', nombre: 'Juanjo', user_id: 'u1', handicap_de_inscripcion: false, scores: {}, handicap: 11.1, tees: 'azul' }
const playerRival: Jugador = { id: 'p2', nombre: 'Rival', user_id: 'u2', handicap_de_inscripcion: false, scores: {}, handicap: 5.0, tees: 'azul' }

describe('useScoreboardCalc', () => {
  const baseRonda: RondaInput = {
    holes: 18,
    modo_juego: 'gross',
    formato_juego: 'stroke_play',
    hoyo_inicio: 1,
  }

  const baseInput = {
    ronda: baseRonda,
    activeJugadorId: 'p1',
    jugadores: [playerJuanjo],
    scores: { p1: { 1: 4, 2: 5, 3: 3 } },
    parMap: { 1: 4, 2: 5, 3: 3, 4: 4, 5: 4, 6: 4, 7: 4, 8: 3, 9: 5 },
    holeDataMap: { 1: { numero: 1, par: 4, stroke_index: 1, yardaje: null } } as Record<number, HoleData>,
    playerHcp: { p1: 11 },
    currentHole: 1,
    currentHoleIdx: 0,
    hoyos: Array.from({ length: 18 }, (_, i) => i + 1),
    matchResult: null,
  }

  it('cruce de una llave sin terminar: nada se marca como par (lo decide el comité); fuera de la llave, sí', () => {
    const enLlave = renderHook(() => useScoreboardCalc({ ...baseInput, cruce: { sinTerminar: true, hoyoConfirmado: undefined, reciben: [], matchAlCerrar: null, quedoEnElHoyo: 3 } })).result.current.flags
    expect(enLlave).toMatchObject({ cruceSinTerminar: true, hoyosPorMarcar: 0, cruceQuedoEnElHoyo: 3 })
    const suelta = renderHook(() => useScoreboardCalc(baseInput)).result.current.flags
    expect(suelta.cruceSinTerminar).toBe(false)
    expect(suelta.hoyosPorMarcar).toBe(15)
  })

  it('totalGross suma solo los hoyos con score', () => {
    const { result } = renderHook(() => useScoreboardCalc(baseInput))
    expect(result.current.totals.totalGross).toBe(12) // 4+5+3
  })

  it('totalOverUnder = gross - par jugado', () => {
    const { result } = renderHook(() => useScoreboardCalc(baseInput))
    // par jugado = 4+5+3 = 12. gross 12. diff 0.
    expect(result.current.totals.totalOverUnder).toBe(0)
  })

  it('modoJuego defaultea a gross si no está seteado', () => {
    const input = { ...baseInput, ronda: { ...baseInput.ronda, modo_juego: undefined as unknown as ModoJuego } }
    const { result } = renderHook(() => useScoreboardCalc(input))
    expect(result.current.mode.modoJuego).toBe('gross')
  })

  it('formatoJuego defaultea a stroke_play si no está seteado', () => {
    const input = { ...baseInput, ronda: { ...baseInput.ronda, formato_juego: undefined as unknown as FormatoJuego } }
    const { result } = renderHook(() => useScoreboardCalc(input))
    expect(result.current.mode.formatoJuego).toBe('stroke_play')
  })

  it('hasStrokeAdvantage no tira ReferenceError (regresión bug 12-may)', () => {
    const { result } = renderHook(() => useScoreboardCalc(baseInput))
    // El bug 12-may era: hasStrokeAdvantage usaba modoJuego antes de ser declarada.
    // Si el hook devuelve sin throw, eso lo verifica estructuralmente.
    expect(typeof result.current.current.strokeAdvantageOnHole).toBe('boolean')
  })

  it('frontNine / backNine split correctamente con 18 hoyos', () => {
    const input = { ...baseInput, scores: { p1: { 1: 4, 2: 4, 10: 5, 11: 5 } } }
    const { result } = renderHook(() => useScoreboardCalc(input))
    expect(result.current.nines.f9Gross).toBe(8)
    expect(result.current.nines.b9Gross).toBe(10)
  })

  it('ronda de 9 desde el 10: suma 10..18 y todo cae en IN (antes: total 0)', () => {
    const input = {
      ...baseInput,
      ronda: { ...baseRonda, holes: 9, hoyo_inicio: 10 },
      hoyos: [10, 11, 12, 13, 14, 15, 16, 17, 18],
      scores: { p1: { 10: 5, 11: 3, 12: 4 } },
      parMap: { 10: 4, 11: 3, 12: 4 },
      currentHole: 12,
      currentHoleIdx: 2,
    }
    const { result } = renderHook(() => useScoreboardCalc(input))
    expect(result.current.totals.totalGross).toBe(12)
    expect(result.current.totals.totalOverUnder).toBe(1)
    expect(result.current.nines.f9Gross).toBe(0)
    expect(result.current.nines.b9Gross).toBe(12)
  })

  // ── Nit 7: edge cases ─────────────────────────────────────────────────

  it('edge: empty scores → totalGross 0 y holesPlayed 0', () => {
    const input = { ...baseInput, scores: { p1: {} } }
    const { result } = renderHook(() => useScoreboardCalc(input))
    expect(result.current.totals.totalGross).toBe(0)
    expect(result.current.totals.holesPlayed).toBe(0)
    expect(result.current.totals.totalOverUnder).toBe(0)
    // canFinalize false: 0 hoyos jugados y no es el último hoyo.
    expect(result.current.flags.canFinalize).toBe(false)
  })

  it('edge: stableford → showStableford true y displayTotal usa puntos', () => {
    const input = {
      ...baseInput,
      ronda: { ...baseInput.ronda, formato_juego: 'stableford' as const },
      // Cargar holeDataMap para los hoyos con score para que stableford compute.
      holeDataMap: {
        1: { numero: 1, par: 4, stroke_index: 1, yardaje: null },
        2: { numero: 2, par: 5, stroke_index: 5, yardaje: null },
        3: { numero: 3, par: 3, stroke_index: 9, yardaje: null },
      } as Record<number, HoleData>,
    }
    const { result } = renderHook(() => useScoreboardCalc(input))
    expect(result.current.mode.showStableford).toBe(true)
    expect(result.current.mode.modoLabel).toBe('Stableford')
    // displayTotal === totalStableford cuando es stableford.
    expect(result.current.display.displayTotal).toBe(result.current.neto.totalStableford)
  })

  it('Stableford con la tabla propia de la tarjeta (rondas_libres.stableford_points): 3 pares gross = 9, no 6', () => {
    const holeDataMap = {
      1: { numero: 1, par: 4, stroke_index: 1, yardaje: null },
      2: { numero: 2, par: 5, stroke_index: 5, yardaje: null },
      3: { numero: 3, par: 3, stroke_index: 9, yardaje: null },
    } as Record<number, HoleData>
    const ronda = { ...baseInput.ronda, formato_juego: 'stableford' as const }
    const propia = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 }
    const oficial = renderHook(() => useScoreboardCalc({ ...baseInput, holeDataMap, ronda }))
    expect(oficial.result.current.neto.totalStableford).toBe(6)
    const conPropia = renderHook(() => useScoreboardCalc({ ...baseInput, holeDataMap, ronda: { ...ronda, stableford_points: propia } }))
    expect(conPropia.result.current.neto.totalStableford).toBe(9)
  })

  it('edge: match play 2-player con diferencia de hcp → el punto sale del motor (diferencia al 100 %, LB-2)', () => {
    // Juanjo (CH 11) vs rival (CH 5): Juanjo recibe 6 golpes, en los SI 1..6. El rival, ninguno.
    // Antes se comparaba CH completo contra CH completo y daba los SI 6..11 (LB-2).
    const holeDataMap = Object.fromEntries(
      Array.from({ length: 18 }, (_, i) => {
        const numero = i + 1
        // SI = numero con swap 6↔7: el hoyo 7 tiene SI 6 y el 6 tiene SI 7.
        const stroke_index = numero === 6 ? 7 : numero === 7 ? 6 : numero
        return [numero, { numero, par: 4, stroke_index, yardaje: null }]
      })
    ) as Record<number, HoleData>
    const ronda = {
      ...baseInput.ronda,
      formato_juego: 'match_play' as const,
      modo_juego: 'neto' as const,
      ronda_libre_jugadores: [playerJuanjo, playerRival],
    }
    const playerHcp = { p1: 11, p2: 5 }
    const matchResult = matchDeLaRonda({
      ronda: { ...ronda, hoyo_inicio: 1 },
      scoresPorJugador: {},
      hoyos: Object.values(holeDataMap),
      courseHcpPorJugador: playerHcp,
    })
    const input = {
      ...baseInput, ronda, jugadores: [playerJuanjo, playerRival], playerHcp, holeDataMap, matchResult,
      currentHole: 7, currentHoleIdx: 6,
    }
    const { result } = renderHook(() => useScoreboardCalc(input))
    expect(result.current.current.strokeAdvantageOnHole).toBe(true)
    expect(result.current.current.strokesOnHole).toBe(1)
    // strokeAdvantageOn recibe el NÚMERO de hoyo.
    expect(result.current.strokeAdvantageOn(1)).toBe(true) // SI 1
    expect(result.current.strokeAdvantageOn(7)).toBe(true) // SI 6
    expect(result.current.strokeAdvantageOn(6)).toBe(false) // SI 7
    expect(result.current.strokeAdvantageOn(11)).toBe(false) // SI 11
    expect(result.current.strokeAdvantageOn(18)).toBe(false)
  })

  it('strokeAdvantageOn expuesto desde el hook (Nit 3)', () => {
    const { result } = renderHook(() => useScoreboardCalc(baseInput))
    expect(typeof result.current.strokeAdvantageOn).toBe('function')
  })

  // ── isStrokePlayNeto: sin golpes por hoyo en stroke play neto ─────────────
  // Reporte inbox 17-jun (Juanjo): en stroke play neto el hándicap se aplica al
  // total, no por hoyo → no se marcan golpes por hoyo. En match play y stableford
  // los golpes por hoyo SÍ importan, así que el flag debe quedar false ahí.
  describe('isStrokePlayNeto', () => {
    it('true sólo en stroke play + neto', () => {
      const input = { ...baseInput, ronda: { ...baseInput.ronda, formato_juego: 'stroke_play' as const, modo_juego: 'neto' as const } }
      const { result } = renderHook(() => useScoreboardCalc(input))
      expect(result.current.mode.isStrokePlayNeto).toBe(true)
      // showNet también true, pero isStrokePlayNeto lo distingue de match play neto.
      expect(result.current.mode.showNet).toBe(true)
    })

    it('false en stroke play gross (no hay golpes que ocultar)', () => {
      const input = { ...baseInput, ronda: { ...baseInput.ronda, formato_juego: 'stroke_play' as const, modo_juego: 'gross' as const } }
      const { result } = renderHook(() => useScoreboardCalc(input))
      expect(result.current.mode.isStrokePlayNeto).toBe(false)
    })

    it('false en match play neto (los golpes por hoyo deciden hoyos)', () => {
      const input = { ...baseInput, ronda: { ...baseInput.ronda, formato_juego: 'match_play' as const, modo_juego: 'neto' as const } }
      const { result } = renderHook(() => useScoreboardCalc(input))
      expect(result.current.mode.isStrokePlayNeto).toBe(false)
      // showNet sigue true en match play neto — por eso no se puede gatear con showNet.
      expect(result.current.mode.showNet).toBe(true)
    })

    it('false en stableford (los golpes por hoyo dan los puntos)', () => {
      const input = { ...baseInput, ronda: { ...baseInput.ronda, formato_juego: 'stableford' as const, modo_juego: 'neto' as const } }
      const { result } = renderHook(() => useScoreboardCalc(input))
      expect(result.current.mode.isStrokePlayNeto).toBe(false)
    })
  })
})
