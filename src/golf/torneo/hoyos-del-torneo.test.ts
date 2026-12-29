// Torneo de 9 hoyos que sale por el 10 (Padre-Hijo del LB Open, 10-dic-2026): cada pieza del motor que antes
// asumía «un torneo de 9 juega 1..9» — el set de hoyos, el par, los ratings de 9 (vuelta y no ida), el course
// handicap que firma el servidor y el board de equipos (neto, «thru», countback). Y la regresión: por el 1, idéntico.
import { describe, it, expect } from 'vitest'
import { hoyosDeLaRondaDelTorneo, puedeSalirPorElDiez } from './tarjeta-del-grupo'
import { hoyosDesdeElUno } from '@/golf/core/hoyos-jugados'
import { parDeLaRondaDelTorneo, parDeLosHoyosJugados, ratingsDe9DelTee } from '@/golf/core/course-handicap'
import { computePlayerCourseHcpSinRedondear } from '@/golf/core/compute-player-course-hcp'
import { courseHandicapDeScoring } from '@/golf/core/hole-scoring'
import { computeScrambleStandings } from '@/golf/leaderboard/team-standings'
import { formatThru } from '@/golf/leaderboard/thru'

// Cancha de 18 par 71: ida par 36, vuelta par 35. SI de la vuelta: el 14 es el más difícil de los nueve.
const PARES = [4, 4, 3, 5, 4, 4, 3, 5, 4, /* vuelta */ 4, 5, 4, 3, 4, 4, 4, 3, 4]
const SI = [1, 3, 5, 7, 9, 11, 13, 15, 17, /* vuelta */ 8, 12, 16, 18, 2, 4, 6, 10, 14]
const CATALOGO = PARES.map((par, i) => ({ numero: i + 1, par, stroke_index: SI[i] }))

// Tee real de Los Leones (VARONES, 75.1/142): publica la ida y la vuelta por separado.
const TEE = {
  id: 'tee-azul', nombre: 'Azules', rating: 75.1, slope: 142, yardaje_total: 7132, genero: 'M',
  front_course_rating: 37.8, front_slope_rating: 137, back_course_rating: 37.3, back_slope_rating: 147,
}

describe('hoyosDeLaRondaDelTorneo / puedeSalirPorElDiez', () => {
  it('9 hoyos por el 10 juega 10..18; por el 1 (o sin dato, o un valor fuera del CHECK) juega 1..N', () => {
    expect(hoyosDeLaRondaDelTorneo(10, 9, 'scramble')).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
    expect(hoyosDeLaRondaDelTorneo(1, 9, 'scramble')).toEqual(hoyosDesdeElUno(9))
    expect(hoyosDeLaRondaDelTorneo(null, 18, 'scramble')).toEqual(hoyosDesdeElUno(18))
    expect(hoyosDeLaRondaDelTorneo(5, 9, 'scramble')).toEqual(hoyosDesdeElUno(9))
    expect(hoyosDeLaRondaDelTorneo(undefined, 9, 'scramble')).toEqual(hoyosDesdeElUno(9))
  })

  it('un 10 en un torneo que no puede salir por el 10 (individual, mejor bola, 18 hoyos) juega 1..N: el lector no lo cree', () => {
    expect(hoyosDeLaRondaDelTorneo(10, 9, 'stroke_play')).toEqual(hoyosDesdeElUno(9))
    expect(hoyosDeLaRondaDelTorneo(10, 9, 'best_ball')).toEqual(hoyosDesdeElUno(9))
    expect(hoyosDeLaRondaDelTorneo(10, 18, 'scramble')).toEqual(hoyosDesdeElUno(18))
  })

  it('solo un 9 hoyos de bola compartida puede salir por el 10', () => {
    expect(puedeSalirPorElDiez(9, 'scramble')).toBe(true)
    expect(puedeSalirPorElDiez(9, 'foursome')).toBe(true)
    expect(puedeSalirPorElDiez(18, 'scramble')).toBe(false)
    expect(puedeSalirPorElDiez(null, 'scramble')).toBe(false)
    for (const f of ['stroke_play', 'stableford', 'best_ball', 'match_play', null]) expect(puedeSalirPorElDiez(9, f)).toBe(false)
  })
})

describe('par de la ronda por el 10', () => {
  it('suma el par de 10-18 (35), no el de la ida (36)', () => {
    expect(parDeLosHoyosJugados(CATALOGO, 9, 10)).toBe(35)
    expect(parDeLaRondaDelTorneo(CATALOGO, 9, 71, 10)).toBe(35)
  })

  it('regresión: por el 1 (o sin el argumento) es el corte de siempre', () => {
    expect(parDeLosHoyosJugados(CATALOGO, 9)).toBe(36)
    expect(parDeLosHoyosJugados(CATALOGO, 9, 1)).toBe(36)
    expect(parDeLaRondaDelTorneo(CATALOGO, 18, 71, 1)).toBe(71)
    expect(parDeLaRondaDelTorneo(CATALOGO, 18, 71)).toBe(71)
    // Sin catálogo no hay hoyos que mirar: el par publicado, igual por cualquiera de los dos lados.
    expect(parDeLaRondaDelTorneo([], 9, 72, 10)).toBe(parDeLaRondaDelTorneo([], 9, 72))
  })

  it('un 18 por el 10 recorre los 18 (10..18 y 1..9): el par es el de la cancha', () => {
    expect(parDeLosHoyosJugados(CATALOGO, 18, 10)).toBe(71)
  })
})

describe('ratings de 9 hoyos de la vuelta', () => {
  it('back toma back_* (37.3/147); front y el default siguen tomando front_* (37.8/137)', () => {
    expect(ratingsDe9DelTee(TEE, 72, 'back')).toEqual({ courseRating: 37.3, slope: 147 })
    expect(ratingsDe9DelTee(TEE, 72, 'front')).toEqual({ courseRating: 37.8, slope: 137 })
    expect(ratingsDe9DelTee(TEE, 72)).toEqual({ courseRating: 37.8, slope: 137 })
  })

  it('un tee sin ratings de 9 aproxima igual por los dos lados', () => {
    const sinNueve = { rating: 74.8, slope: 131 }
    expect(ratingsDe9DelTee(sinNueve, 72, 'back')).toEqual(ratingsDe9DelTee(sinNueve, 72, 'front'))
  })

  it('course handicap de 9 por el 10: índice 10 → 5·147/113 + (37.3 − 35) = 8.804', () => {
    const jugador = { handicap_at_registration: 10, tee_id: 'tee-azul' }
    const torneo = { tees: 'Azules', courses: { par_total: 71, slope_rating: 142, course_rating: 75.1 } }
    expect(computePlayerCourseHcpSinRedondear(jugador, torneo, [TEE], 35, 9, 'back')).toBeCloseTo(5 * 147 / 113 + 2.3, 6)
    // Regresión: la ida con su par (36) es la fórmula de siempre.
    expect(computePlayerCourseHcpSinRedondear(jugador, torneo, [TEE], 36, 9)).toBeCloseTo(5 * 137 / 113 + 1.8, 6)
  })
})

describe('courseHandicapDeScoring (lo que firma /api/game) por el 10', () => {
  const base = {
    mode: 'whs',
    player: { handicap_at_registration: 10, tee_id: 'tee-azul' },
    tournament: { tees: 'Azules', courses: { par_total: 71, slope_rating: 142, course_rating: 75.1 } },
    courseTees: [TEE],
    courseHoles: CATALOGO,
    holeCount: 9,
    hcpPct: 100,
  }

  it('par de 10-18 y ratings de la vuelta: round(8.804) = 9', () => {
    expect(courseHandicapDeScoring({ ...base, hoyoInicio: 10 })).toBe(9)
  })

  it('regresión: sin hoyoInicio (o 1) es la ida: round(5·137/113 + 1.8) = round(7.862) = 8', () => {
    expect(courseHandicapDeScoring(base)).toBe(8)
    expect(courseHandicapDeScoring({ ...base, hoyoInicio: 1 })).toBe(8)
  })
})

describe('board de equipos por el 10: neto, thru y countback sobre 10-18', () => {
  const hoyos = hoyosDeLaRondaDelTorneo(10, 9, 'scramble')
  const par = Object.fromEntries(CATALOGO.map((h) => [h.numero, h.par]))
  /** Tarjeta a par en 10..18 salvo los ajustes. */
  const tarjeta = (ajustes: Record<number, number> = {}, hasta = 18) =>
    Object.fromEntries(hoyos.filter((h) => h <= hasta).map((h) => [String(h), par[h] + (ajustes[h] ?? 0)]))

  it('lee los scores con claves 10..18 (antes, filtrando numero ≤ 9, el equipo salía sin hoyos)', () => {
    const [eq] = computeScrambleStandings([{ id: 'a', nombre: 'A', scores: tarjeta(), teamHandicap: 0, teamHandicapJuego: 0 }], CATALOGO, 35, 'scramble', 'neto', 'ultimos_hoyos', hoyos)
    expect(eq.holes.map((h) => h.numero)).toEqual(hoyos)
    expect(eq.holesPlayed).toBe(9)
    expect(eq.totalGross).toBe(35)
    expect(eq.overUnderGross).toBe(0)
    expect(formatThru(eq.holesPlayed, 9)).toBe('F')
  })

  it('el golpe de hándicap cae en el SI más difícil de LOS NUEVE jugados (el 14), y el thru cuenta solo esos', () => {
    const [eq] = computeScrambleStandings([{ id: 'a', nombre: 'A', scores: tarjeta({}, 14), teamHandicap: 2, teamHandicapJuego: 1 }], CATALOGO, 35, 'scramble', 'neto', 'ultimos_hoyos', hoyos)
    expect(eq.holes.find((h) => h.numero === 14)?.strokesRecibidos).toBe(1)
    expect(eq.holes.filter((h) => h.strokesRecibidos > 0).map((h) => h.numero)).toEqual([14])
    expect(eq.holesPlayed).toBe(5)
    expect(formatThru(eq.holesPlayed, 9)).toBe('5')
    expect(eq.overUnderNeto).toBe(-1)
  })

  it('countback: empatados en 9 hoyos, gana el mejor de los últimos 6 = 13-18', () => {
    // A: +1 en el 10 y −1 en el 18 · B: −1 en el 10 y +1 en el 13. Los dos E. Últimos 6 (13-18): A −1, B +1 → A.
    const A = { id: 'a', nombre: 'A', scores: tarjeta({ 10: 1, 18: -1 }), teamHandicap: 0, teamHandicapJuego: 0 }
    const B = { id: 'b', nombre: 'B', scores: tarjeta({ 10: -1, 13: 1 }), teamHandicap: 0, teamHandicapJuego: 0 }
    const out = computeScrambleStandings([B, A], CATALOGO, 35, 'scramble', 'neto', 'ultimos_hoyos', hoyos)
    expect(out.map((t) => t.teamId)).toEqual(['a', 'b'])
    expect(out[0].claveEmpate).not.toBe(out[1].claveEmpate)
  })

  it('countback: iguales en 13-18, decide 16-18 y después el 18', () => {
    const A = { id: 'a', nombre: 'A', scores: tarjeta({ 15: -1, 18: 1 }), teamHandicap: 0, teamHandicapJuego: 0 }
    const B = { id: 'b', nombre: 'B', scores: tarjeta({ 15: 1, 18: -1 }), teamHandicap: 0, teamHandicapJuego: 0 }
    // Últimos 6: los dos E. Últimos 3 (16-18): A +1, B −1 → B.
    expect(computeScrambleStandings([A, B], CATALOGO, 35, 'scramble', 'neto', 'ultimos_hoyos', hoyos).map((t) => t.teamId)).toEqual(['b', 'a'])
  })

  it('regresión: por el 1, el set [1..9] da exactamente lo que daba el filtro viejo', () => {
    const scores = Object.fromEntries(hoyosDesdeElUno(9).map((h) => [String(h), par[h] + (h === 3 ? 1 : 0)]))
    const team = { id: 'a', nombre: 'A', scores, teamHandicap: 6, teamHandicapJuego: 3 }
    const viejo = computeScrambleStandings([team], CATALOGO.filter((h) => h.numero <= 9), 36, 'scramble', 'neto', 'ultimos_hoyos')
    const nuevo = computeScrambleStandings([team], CATALOGO, 36, 'scramble', 'neto', 'ultimos_hoyos', hoyosDeLaRondaDelTorneo(1, 9, 'scramble'))
    expect(nuevo).toEqual(viejo)
  })
})
