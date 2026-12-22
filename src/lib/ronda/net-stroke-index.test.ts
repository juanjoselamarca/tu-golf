import { describe, it, expect } from 'vitest'
import { buildLeaderboard } from './leaderboard'
import {
  normalizeStrokeIndexMap,
  isValidStrokeIndexPermutation,
} from '@/golf/core/stroke-index'
import { strokesRecibidosEnHoyo } from '@/golf/core/stableford-score'
import type { Jugador } from '@/types/ronda'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'

/**
 * Regresión del bug de campo 24-jun-2026 (inbox e6408e3c): "Error en net +12
 * para Don Jorge". El stroke index de Los Leones (y de 47/69 canchas chilenas)
 * tenía DUPLICADOS y HUECOS en el catálogo → `strokesRecibidosEnHoyo` contaba mal
 * los hoyos con SI bajo → el course handicap 25 solo alocaba 23 golpes → el net
 * 18h salía +12 (84) en vez de +10 (82). El fix normaliza el SI por rango antes
 * de alocar, restaurando el invariante "net 18h total = gross − courseHandicap".
 */

// Datos reales de la ronda reportada (Los Leones, dorado, par 72, CH 25).
const PAR: Record<number, number> = {
  1: 4, 2: 4, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4, 9: 5,
  10: 4, 11: 3, 12: 4, 13: 4, 14: 3, 15: 4, 16: 4, 17: 5, 18: 5,
}
// SI CORRUPTO tal cual estaba en course_holes: dups (10,14,15), faltan (3,6,12).
const SI_CORRUPTO: Record<number, number> = {
  1: 17, 2: 7, 3: 15, 4: 1, 5: 13, 6: 15, 7: 5, 8: 9, 9: 11,
  10: 14, 11: 18, 12: 14, 13: 2, 14: 16, 15: 4, 16: 8, 17: 10, 18: 10,
}
const DON_JORGE_SCORES: Record<string, number> = {
  '1': 5, '2': 8, '3': 5, '4': 7, '5': 5, '6': 4, '7': 7, '8': 5, '9': 7,
  '10': 7, '11': 4, '12': 8, '13': 6, '14': 4, '15': 5, '16': 6, '17': 7, '18': 7,
}

function jugador(id: string, scores: Record<string, number>, handicap: number): Jugador {
  return { id, nombre: id, user_id: null, handicap_de_inscripcion: false, scores, handicap }
}

describe('stroke index corrupto → normalización del net (bug Don Jorge)', () => {
  it('detecta el SI corrupto de Los Leones como permutación inválida', () => {
    expect(isValidStrokeIndexPermutation(SI_CORRUPTO, 18)).toBe(false)
  })

  it('normaliza a una permutación válida 1..18 (no-op si ya era válida)', () => {
    const norm = normalizeStrokeIndexMap(SI_CORRUPTO, 18)
    expect(isValidStrokeIndexPermutation(norm, 18)).toBe(true)
    // Un siMap ya válido queda idéntico (rank == SI).
    const valido = { 1: 1, 2: 2, 3: 3 }
    expect(normalizeStrokeIndexMap(valido, 3)).toEqual(valido)
  })

  it('con SI normalizado, la alocación suma EXACTAMENTE el course handicap (25)', () => {
    const norm = normalizeStrokeIndexMap(SI_CORRUPTO, 18)
    let total = 0
    for (let h = 1; h <= 18; h++) total += strokesRecibidosEnHoyo(25, norm[h], 18)
    expect(total).toBe(25)
  })

  it('con el SI crudo corrupto se perdían golpes (solo 23 de 25) — la causa raíz', () => {
    let total = 0
    for (let h = 1; h <= 18; h++) total += strokesRecibidosEnHoyo(25, SI_CORRUPTO[h], 18)
    expect(total).toBe(23) // ← el bug: 2 golpes de hándicap no se alocaban
  })

  it('buildLeaderboard: el net de Don Jorge es +10 (82), no +12 (84)', () => {
    const lb = buildLeaderboard({ tablaStableford: TABLA_STABLEFORD_OFICIAL,
      jugadores: [jugador('dj', DON_JORGE_SCORES, 25)],
      holes: 18,
      parMap: PAR,
      siMap: SI_CORRUPTO,
      courseHcpMap: { dj: 25 },
      modoJuego: 'neto',
      formatoJuego: 'stroke_play',
    })
    expect(lb[0].vsParGross).toBe(35) // 107 vs par 72
    expect(lb[0].vsParNeto).toBe(10) // 82 net (= 107 − 25), NO 12
  })

  it('9h: el front-9 de una cancha 18h (SI 1..17 impares) normaliza a 1..9 y aloca el CH exacto', () => {
    // Cancha de 18h jugada como loop de 9h "ida": el catálogo numera el SI 1..18
    // sobre los 18 hoyos, así que el front-9 trae SI impares hasta 17 (pasa en 166
    // canchas). Con roundHoles=9 y el SI crudo, los hoyos con SI>9 no reciben su
    // golpe → el net 9h se infla. Normalizado por rango a 1..9, el reparto es exacto.
    const SI_FRONT9: Record<number, number> = { 1: 1, 2: 3, 3: 5, 4: 7, 5: 9, 6: 11, 7: 13, 8: 15, 9: 17 }
    const CH9 = 5
    let crudo = 0
    let norm = 0
    const normMap = normalizeStrokeIndexMap(SI_FRONT9, 9)
    for (let h = 1; h <= 9; h++) {
      crudo += strokesRecibidosEnHoyo(CH9, SI_FRONT9[h], 9)
      norm += strokesRecibidosEnHoyo(CH9, normMap[h], 9)
    }
    expect(isValidStrokeIndexPermutation(SI_FRONT9, 9)).toBe(false) // SI>9 presentes
    expect(crudo).toBe(3) // ← el bug 9h: solo 3 de 5 golpes se alocaban
    expect(norm).toBe(5) // ← fix: exactamente el course handicap de 9h
  })

  it('invariante WHS: net 18h total = gross − courseHandicap, sin importar el SI', () => {
    // El mismo gross y CH con DOS stroke index distintos (uno corrupto, uno limpio)
    // deben dar el MISMO net total. Antes del fix, el corrupto daba +2.
    const limpio: Record<number, number> = {}
    for (let h = 1; h <= 18; h++) limpio[h] = h
    const base = {
      jugadores: [jugador('dj', DON_JORGE_SCORES, 25)],
      holes: 18, parMap: PAR, courseHcpMap: { dj: 25 },
      modoJuego: 'neto' as const, formatoJuego: 'stroke_play' as const,
    }
    const conCorrupto = buildLeaderboard({ tablaStableford: TABLA_STABLEFORD_OFICIAL, ...base, siMap: SI_CORRUPTO })
    const conLimpio = buildLeaderboard({ tablaStableford: TABLA_STABLEFORD_OFICIAL, ...base, siMap: limpio })
    expect(conCorrupto[0].vsParNeto).toBe(conLimpio[0].vsParNeto)
    expect(conCorrupto[0].vsParNeto).toBe(10)
  })
})
