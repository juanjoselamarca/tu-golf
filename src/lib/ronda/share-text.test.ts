import { describe, it, expect } from 'vitest'
import { buildShareText } from './share'
import { buildLeaderboard } from './leaderboard'
import { rankTeams, type TeamShareRow } from './team-ranking'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import type { FormatoJuego, Jugador, ModoJuego, RondaLibre } from '@/types/ronda'

const HOYOS = Array.from({ length: 9 }, (_, i) => i + 1)
const parMap = Object.fromEntries(HOYOS.map(h => [h, 4]))
const siMap = Object.fromEntries(HOYOS.map(h => [h, h]))
const total = (golpes: number) => Object.fromEntries(HOYOS.map((h, i) => [h, 4 + (i < golpes - 36 ? 1 : 0)]))
const jugador = (id: string, nombre: string, golpes: number) => ({
  id, nombre, user_id: null, handicap: 0, handicap_de_inscripcion: false, scores: golpes ? total(golpes) : {},
}) as unknown as Jugador

function texto(
  jugadores: Jugador[],
  o: { modo?: ModoJuego; formato?: FormatoJuego; hcp?: Record<string, number>; sinIndice?: string[]; fin?: boolean; equipos?: TeamShareRow[]; sinCancha?: boolean } = {},
) {
  const { modo = 'gross', formato = 'stroke_play', hcp = {}, sinIndice = [], fin = true, equipos = [], sinCancha } = o
  const pares = sinCancha ? {} : parMap
  const ronda = {
    course_name: 'C.G. Los Leones', holes: 9, hoyo_inicio: 1, modo_juego: modo, formato_juego: formato, ronda_libre_jugadores: jugadores,
  } as unknown as RondaLibre
  const leaderboard = buildLeaderboard({
    jugadores, holes: 9, hoyoInicio: 1, parMap: pares, siMap, courseHcpMap: hcp, modoJuego: modo, formatoJuego: formato,
    tablaStableford: TABLA_STABLEFORD_OFICIAL, sinIndice: new Set(sinIndice),
  })
  return buildShareText({ ronda, leaderboard, equipos, parMap: pares, siMap, courseHcpMap: hcp, isFinished: fin })
}

describe('buildShareText — el líder es el primero de la tabla (#1277)', () => {
  // Ana hace menos golpes; Beto gana en neto con 9 golpes de ventaja.
  const dos = [jugador('ana', 'Ana', 37), jugador('beto', 'Beto', 40)]

  it('neto: nombra al líder neto y lo rotula', () => {
    expect(texto(dos, { modo: 'neto', hcp: { ana: 0, beto: 9 } })).toBe('Beto ganó con -5 neto en C.G. Los Leones — Mira la tarjeta')
  })
  it('en juego: solo invita a seguirla, sin nombres ni scores que quedarían viejos', () => {
    expect(texto(dos, { fin: false })).toBe('Ronda en vivo en C.G. Los Leones. Síguela hoyo a hoyo:')
    expect(texto(dos, { fin: false, modo: 'neto', formato: 'stableford' })).not.toMatch(/Ana|Beto/)
  })
  it('gross: ganó, con golpes y vs par', () => {
    expect(texto(dos)).toBe('Ana ganó con 37 (+1) en C.G. Los Leones — Mira la tarjeta')
  })
  it('un jugador solo no le gana a nadie', () => {
    expect(texto([dos[0]])).toBe('Ana hizo 37 (+1) en C.G. Los Leones — Mira la tarjeta')
  })
  it('empate: van los empatados, no uno solo', () => {
    expect(texto([jugador('a', 'Ana', 38), jugador('b', 'Beto', 38)]))
      .toBe('Empate en 38 (+2): Ana y Beto. C.G. Los Leones — Mira la tarjeta')
    expect(texto(['a', 'b', 'c', 'd'].map(n => jugador(n, n, 38)))).toContain('Empate en 38 (+2): 4 en el primer lugar.')
  })
  it('empate en vs par con distintos hoyos: solo lo que comparten', () => {
    const parcial = { ...jugador('b', 'Beto', 36), scores: { 1: 4 } } as unknown as Jugador
    expect(texto([jugador('a', 'Ana', 36), parcial])).toContain('Empate en E: Ana y Beto.')
  })
  it('neto con todos sin índice: no nombra a nadie', () => {
    expect(texto(dos, { modo: 'neto', sinIndice: ['ana', 'beto'] })).toBe('Ronda en C.G. Los Leones — Mira la tarjeta')
  })
  it('sin cancha y con distintos hoyos: empatan sin un número que no comparten', () => {
    const parcial = { ...jugador('b', 'Beto', 36), scores: { 1: 4 } } as unknown as Jugador
    expect(texto([jugador('a', 'Ana', 36), parcial], { sinCancha: true })).toContain('Empate: Ana y Beto.')
  })
  it('sin cancha en el catálogo: golpes, sin un vs par inventado', () => {
    expect(texto(dos, { sinCancha: true })).toBe('Ana ganó con 37 golpes en C.G. Los Leones — Mira la tarjeta')
  })
})

describe('buildShareText — match play', () => {
  // Beto gana hoyos pero lleva más golpes.
  const match = (n: number, beto: (i: number) => number, fin = false) => {
    const h = HOYOS.slice(0, n)
    const con = (id: string, nombre: string, s: (i: number) => number) => ({ ...jugador(id, nombre, 0), scores: Object.fromEntries(h.map((x, i) => [x, s(i)])) }) as unknown as Jugador
    return texto([con('a', 'Ana', () => 5), con('b', 'Beto', beto)], { formato: 'match_play', fin })
  }
  it('definido: ganó, pero solo con la ronda cerrada (en juego no lleva marcador)', () => {
    expect(match(6, i => i === 0 ? 15 : 4, true)).toContain('Beto ganó 4&3')
    expect(match(6, i => i === 0 ? 15 : 4)).toBe('Ronda en vivo en C.G. Los Leones. Síguela hoyo a hoyo:')
  })
  it('en juego: solo el link, sin decir quién va arriba', () => {
    expect(match(3, i => i === 0 ? 15 : 4)).toBe('Ronda en vivo en C.G. Los Leones. Síguela hoyo a hoyo:')
  })
  it('empatado tras el último hoyo y cerrada: All Square', () => {
    expect(match(9, () => 5, true)).toContain('Match Play: All Square')
  })
})

describe('buildShareText — por equipos', () => {
  const equipo = (nombre: string, diff: number, extra: Partial<TeamShareRow> = {}): TeamShareRow =>
    ({ id: nombre, nombre, jugadores: [], score: 0, gross: 0, diff, diffGross: 0, holesPlayed: 9, sinHandicap: false, ...extra })
  const j = [jugador('ana', 'Ana', 37), jugador('beto', 'Beto', 40)]

  it('best ball: nombra al equipo, no a un jugador', () => {
    const jugadores = [...j, jugador('c', 'Caro', 39), jugador('d', 'Dani', 41)]
    const equipos = rankTeams({
      equipos: [['e1', 'Los Cóndores', 'ana', 'beto'], ['e2', 'Las Águilas', 'c', 'd']].map(([id, nombre, ...jugadorIds]) => (
        { id, nombre, jugadorIds, scores: {}, handicap_equipo: null, handicap_equipo_juego: null })),
      jugadores, parMap, siMap, courseHcpMap: {}, holes: 9, hoyoInicio: 1, formato: 'best_ball', modo: 'gross',
    })
    expect(texto(jugadores, { formato: 'best_ball', equipos })).toBe('Los Cóndores ganó con +1 en C.G. Los Leones — Mira la tarjeta')
  })
  it('neto rotulado; con empate van los dos', () => {
    expect(texto(j, { formato: 'scramble', modo: 'neto', equipos: [equipo('Uno', -7), equipo('Dos', -3)] })).toContain('Uno ganó con -7 neto')
    expect(texto(j, { formato: 'scramble', modo: 'neto', equipos: [equipo('Uno', -7), equipo('Dos', -7)] })).toContain('Empate en -7 neto: Uno y Dos.')
  })
  it('a un equipo le falta el hándicap: no se corona a nadie', () => {
    const equipos = [equipo('Uno', -7), equipo('Dos', 2, { sinHandicap: true })]
    expect(texto(j, { formato: 'scramble', modo: 'neto', equipos })).toBe('Sin ganador neto (falta un hándicap) en C.G. Los Leones — Mira la tarjeta')
  })
  it('un equipo solo sin hándicap: juega contra el par, con su gross rotulado', () => {
    expect(texto(j, { formato: 'scramble', modo: 'neto', equipos: [equipo('Uno', 2, { sinHandicap: true })] })).toContain('Uno hizo +2 gross')
  })
})
