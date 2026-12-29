import { describe, it, expect } from 'vitest'
import { rankTeams, type Equipo, type RankTeamsInput } from './team-ranking'
import { computeScrambleStandings } from '@/golf/leaderboard/team-standings'

// parMap + siMap mínimos para una "ronda" de 9 hoyos par-4
const parMap = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 4]))
const siMap = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, i + 1]))

const baseJugadores = [
  { id: 'j1', nombre: 'Ana',    handicap: 10, scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } },
  { id: 'j2', nombre: 'Bruno',  handicap: 20, scores: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 7: 5, 8: 5, 9: 5 } },
  { id: 'j3', nombre: 'Carla',  handicap: 15, scores: { 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 6, 8: 6, 9: 6 } },
  { id: 'j4', nombre: 'Diego',  handicap: 8,  scores: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3 } },
]

const baseEquipos = [
  { id: 'e1', nombre: 'Team A', handicap_equipo: null, handicap_equipo_juego: null, jugadorIds: ['j1', 'j4'], scores: { 1: 3, 2: 4, 3: 3, 4: 4, 5: 3, 6: 4, 7: 3, 8: 4, 9: 3 } },
  { id: 'e2', nombre: 'Team B', handicap_equipo: null, handicap_equipo_juego: null, jugadorIds: ['j2', 'j3'], scores: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 7: 5, 8: 5, 9: 5 } },
]

// Course handicaps RESUELTOS a 9h (≈ índice/2 en cancha estándar) — lo que best_ball
// debe usar para no repartir el índice crudo (paridad con el board).
const courseHcpMap = { j1: 5, j2: 10, j3: 8, j4: 4 }

const baseInput: RankTeamsInput = {
  equipos: baseEquipos,
  jugadores: baseJugadores,
  parMap, siMap, courseHcpMap, holes: 9,
  formato: 'scramble',
  modo: 'gross',
}

describe('rankTeams', () => {
  it('retorna [] para formato individual (no team format)', () => {
    expect(rankTeams({ ...baseInput, formato: 'stroke_play' })).toEqual([])
    expect(rankTeams({ ...baseInput, formato: 'stableford' })).toEqual([])
    expect(rankTeams({ ...baseInput, formato: 'match_play' })).toEqual([])
  })

  it('retorna [] si no hay equipos', () => {
    expect(rankTeams({ ...baseInput, equipos: [] })).toEqual([])
  })

  it('retorna [] si parMap está vacío', () => {
    expect(rankTeams({ ...baseInput, parMap: {} })).toEqual([])
  })

  it('scramble gross: ordena por vs par ascendente', () => {
    const rows = rankTeams({ ...baseInput, formato: 'scramble', modo: 'gross' })
    expect(rows).toHaveLength(2)
    expect(rows[0].nombre).toBe('Team A') // 31 (-5) < 45 (+9)
    expect(rows[1].nombre).toBe('Team B')
    expect(rows[0].holesPlayed).toBe(9)
  })

  // Revisión del PR #757 (09-nov-2026): ordenaba por golpes brutos en gross, y la
  // tabla de abajo por vs par. Con un hoyo sin anotar nombraban a distinto primero.
  it('scramble gross con distinta cantidad de hoyos anotados: manda el vs par, no los golpes', () => {
    const rows = rankTeams({
      ...baseInput, formato: 'scramble', modo: 'gross',
      equipos: [
        // 9 hoyos, 40 golpes: +4
        { ...baseEquipos[0], nombre: 'Completo', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 5, 7: 5, 8: 5, 9: 5 } },
        // 8 hoyos (olvidó el 9), 37 golpes sobre par 32: +5
        { ...baseEquipos[1], nombre: 'Le falta uno', scores: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 4, 6: 4, 7: 4, 8: 5 } },
      ],
    })
    expect(rows.map(r => r.nombre)).toEqual(['Completo', 'Le falta uno'])
    expect(rows[0]).toMatchObject({ score: 40, diff: 4, holesPlayed: 9 })
    expect(rows[1]).toMatchObject({ score: 37, diff: 5, holesPlayed: 8 })
  })

  it('un equipo que no anotó ningún hoyo va al final, no gana con "E"', () => {
    const rows = rankTeams({
      ...baseInput, formato: 'scramble', modo: 'gross',
      equipos: [
        { ...baseEquipos[0], nombre: 'Vacío', scores: {} },
        { ...baseEquipos[1], nombre: 'Jugó', scores: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 7: 5, 8: 5, 9: 5 } },
      ],
    })
    expect(rows.map(r => r.nombre)).toEqual(['Jugó', 'Vacío'])
    expect(rows[1]).toMatchObject({ score: 0, diff: 0, holesPlayed: 0 })
  })

  it('nombra al mismo primero que la tabla de equipos (team-standings)', () => {
    const equipos: Equipo[] = [
      { ...baseEquipos[0], id: 'a', nombre: 'A', scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 5, 7: 5, 8: 5, 9: 5 } },
      { ...baseEquipos[1], id: 'b', nombre: 'B', scores: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 4, 6: 4, 7: 4, 8: 5 } },
      { ...baseEquipos[1], id: 'c', nombre: 'C', scores: {} },
    ]
    const rows = rankTeams({ ...baseInput, formato: 'scramble', modo: 'gross', equipos })
    const holes = Object.keys(parMap).map(n => ({ numero: Number(n), par: parMap[Number(n)], stroke_index: siMap[Number(n)] }))
    const tabla = computeScrambleStandings(
      equipos.map(e => ({ id: e.id, nombre: e.nombre, scores: e.scores, teamHandicap: e.handicap_equipo, teamHandicapJuego: e.handicap_equipo_juego })),
      holes, 36, 'scramble', 'gross', 'ultimos_hoyos',
    )
    expect(rows.map(r => r.nombre)).toEqual(tabla.map(t => t.teamNombre))
    // No solo el orden: los mismos números (vs par y hoyos anotados) fila a fila.
    expect(rows.map(r => ({ diff: r.diff, holesPlayed: r.holesPlayed })))
      .toEqual(tabla.map(t => ({ diff: t.overUnderGross, holesPlayed: t.holesPlayed })))
  })

  it('en neto con handicap_equipo nombra al mismo primero y con los mismos números que la tabla', () => {
    // Igual bruto (9 hoyos, 40 golpes); el handicap de equipo que puntúa decide.
    const equipos: Equipo[] = [
      { ...baseEquipos[0], id: 'a', nombre: 'A', handicap_equipo: 8, handicap_equipo_juego: 4, scores: { 1: 5, 2: 5, 3: 4, 4: 4, 5: 5, 6: 4, 7: 4, 8: 5, 9: 4 } },
      { ...baseEquipos[1], id: 'b', nombre: 'B', handicap_equipo: 16, handicap_equipo_juego: 8, scores: { 1: 4, 2: 4, 3: 5, 4: 5, 5: 4, 6: 5, 7: 5, 8: 4, 9: 4 } },
    ]
    const rows = rankTeams({ ...baseInput, formato: 'scramble', modo: 'neto', equipos })
    const holes = Object.keys(parMap).map(n => ({ numero: Number(n), par: parMap[Number(n)], stroke_index: siMap[Number(n)] }))
    const tabla = computeScrambleStandings(
      equipos.map(e => ({ id: e.id, nombre: e.nombre, scores: e.scores, teamHandicap: e.handicap_equipo, teamHandicapJuego: e.handicap_equipo_juego })),
      holes, 36, 'scramble', 'neto', 'ultimos_hoyos',
    )
    expect(rows.map(r => r.nombre)).toEqual(['B', 'A'])
    expect(rows.map(r => r.nombre)).toEqual(tabla.map(t => t.teamNombre))
    expect(rows.map(r => ({ score: r.score, diff: r.diff })))
      .toEqual(tabla.map(t => ({ score: t.totalNeto, diff: t.overUnderNeto })))
  })

  it('scramble neto: ordena por overUnderNeto ascendente (bug fix Apr-18)', () => {
    const rows = rankTeams({ ...baseInput, formato: 'scramble', modo: 'neto' })
    // El bug de Apr-18 era que `isStab = formato === 'stableford' || modo === 'neto'`
    // hacía que estos equipos se ordenaran por totalStableford (0), rompiendo orden.
    // Verificamos que el score mostrado es totalNeto, no 0.
    expect(rows[0].score).toBeGreaterThan(0)
    expect(rows[0].diff).not.toBe(0)
  })

  it('best_ball gross: usa el mejor score del equipo por hoyo', () => {
    const rows = rankTeams({
      ...baseInput,
      formato: 'best_ball',
      equipos: [
        { id: 'e1', nombre: 'Team A', handicap_equipo: null, handicap_equipo_juego: null, jugadorIds: ['j1', 'j4'], scores: {} },
        { id: 'e2', nombre: 'Team B', handicap_equipo: null, handicap_equipo_juego: null, jugadorIds: ['j2', 'j3'], scores: {} },
      ],
    })
    expect(rows).toHaveLength(2)
    // Team A: Diego (3s) mejor que Ana (4s) → 27 gross
    // Team B: Bruno (5s) mejor que Carla (6s) → 45 gross
    expect(rows[0].nombre).toBe('Team A')
    expect(rows[0].score).toBe(27)
  })

  it('best_ball neto 9h: usa el course handicap RESUELTO (courseHcpMap), no el índice crudo', () => {
    // Bruno (j2): índice 20, course handicap 9h resuelto = 10 (courseHcpMap.j2).
    // Gross 45 (todo 5). Con CH 10 sobre 9 hoyos = 10 golpes (1/hoyo + 1 en el más
    // difícil, cap 9h) → neto 35. Usar el índice crudo 20 daría muchos más golpes
    // (bug del winner box / share). El 36 previo perdía el 10º golpe (bug "net +12").
    const rows = rankTeams({
      ...baseInput,
      formato: 'best_ball',
      modo: 'neto',
      equipos: [
        { id: 'e1', nombre: 'Solo', handicap_equipo: null, handicap_equipo_juego: null, jugadorIds: ['j2'], scores: {} },
      ],
    })
    expect(rows[0].score).toBe(35) // neto con CH 10 alocado sobre 9 hoyos (10 golpes)
  })

  it('foursome gross: usa scores de equipo (alternating)', () => {
    const rows = rankTeams({
      ...baseInput,
      formato: 'foursome',
      equipos: [
        { id: 'e1', nombre: 'Team A', handicap_equipo: null, handicap_equipo_juego: null, jugadorIds: ['j1', 'j4'], scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4 } },
      ],
    })
    expect(rows).toHaveLength(1)
    expect(rows[0].score).toBe(36)
  })

  it('incluye nombres de jugadores en el row', () => {
    const rows = rankTeams(baseInput)
    expect(rows[0].jugadores).toContain('Ana')
    expect(rows[0].jugadores).toContain('Diego')
  })

  // #602 — paridad con el scorer: el ranking juega el handicap de equipo ALMACENADO.
  it('scramble neto 9h: usa handicap_equipo (10 → 5 golpes en 9h), no el recalculado', () => {
    const rows = rankTeams({
      ...baseInput, formato: 'scramble', modo: 'neto',
      equipos: [{ ...baseEquipos[0], handicap_equipo: 10 }],
    })
    expect(rows[0].score).toBe(31 - 5)
  })

  it('foursome neto 9h: usa handicap_equipo', () => {
    const rows = rankTeams({
      ...baseInput, formato: 'foursome', modo: 'neto',
      equipos: [{ ...baseEquipos[1], handicap_equipo: 6 }],
    })
    expect(rows[0].score).toBe(45 - 3)
    // En neto, el gross viaja aparte para rotularlo bajo el neto (cuadro ganador).
    expect(rows[0].diffGross).toBe(rows[0].diff + 3)
  })

  // Un 9h que parte en el 10 juega los hoyos 10-18: antes el ranking miraba 1-9 y daba 0 jugados.
  it('9h desde el hoyo 10: cuenta los hoyos 10-18', () => {
    const back = (v: number) => Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 10, v]))
    const rows = rankTeams({
      ...baseInput, formato: 'scramble', modo: 'gross', hoyoInicio: 10,
      parMap: back(4), siMap: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 10, i + 1])),
      equipos: [{ ...baseEquipos[0], scores: back(5) }],
    })
    expect(rows[0].score).toBe(45)
    expect(rows[0].diff).toBe(9)
  })
})

describe('rankTeams — equipos de club (scramble rápido)', () => {
  it('no nombra integrantes de un equipo de club (el creador va en el primero solo por la tarjeta)', () => {
    const equipos: Equipo[] = [
      { ...baseEquipos[0], nombre: 'Los Tigres', handicap_equipo: 8, handicap_equipo_juego: 8, handicap_origen: 'club', jugadorIds: ['j1'] },
      { ...baseEquipos[1], nombre: 'Los Pumas', handicap_equipo: 12, handicap_equipo_juego: 12, handicap_origen: 'club', jugadorIds: [] },
    ]
    const rows = rankTeams({ ...baseInput, formato: 'scramble', modo: 'neto', equipos })
    expect(rows.map(r => [r.nombre, r.jugadores])).toEqual([['Los Tigres', []], ['Los Pumas', []]])
  })

  it('un equipo con jugadores sigue nombrando a los suyos', () => {
    const rows = rankTeams({ ...baseInput, formato: 'scramble', modo: 'gross' })
    expect(rows.find(r => r.nombre === 'Team A')?.jugadores).toEqual(['Ana', 'Diego'])
  })
})

// Plan 2026-11-28-hcp-equipo-de-club-despues: el equipo de club sin su hándicap en neto viaja marcado a la imagen
// y al cuadro ganador, que lo rotulan «Sin HCP · gross» / «gross» (el motor juega el hándicap ausente como 0).
describe('rankTeams — equipo de club sin hándicap', () => {
  const club = (id: string, nombre: string, handicap: number | null, golpes: number) => ({
    id, nombre, jugadorIds: [], handicap_equipo: handicap, handicap_equipo_juego: handicap, handicap_origen: 'club' as const,
    scores: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, golpes])),
  })
  it('neto: marca solo al que le falta', () => {
    const rows = rankTeams({ ...baseInput, formato: 'scramble', modo: 'neto', equipos: [club('a', 'Ross', null, 4), club('b', 'Lamarca', 6, 4)] })
    expect(Object.fromEntries(rows.map(r => [r.nombre, r.sinHandicap]))).toEqual({ Ross: true, Lamarca: false })
  })
  it('gross: nadie va marcado (no hay neto que rotular)', () => {
    const rows = rankTeams({ ...baseInput, formato: 'scramble', modo: 'gross', equipos: [club('a', 'Ross', null, 4), club('b', 'Lamarca', 6, 4)] })
    expect(rows.every(r => r.sinHandicap === false)).toBe(true)
  })
})
