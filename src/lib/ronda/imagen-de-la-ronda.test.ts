import { describe, expect, it } from 'vitest'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import type { FormatoJuego, Jugador, ModoJuego, RondaLibre } from '@/types/ronda'
import { imagenDeEquipos, imagenDelMatch, imagenDeMiTarjeta, imagenIndividual } from './imagen-de-la-ronda'
import { buildLeaderboard } from './leaderboard'
import { buildMatchResult } from './match'
import type { TeamShareRow } from './team-ranking'

// Sale por el 10 y el 10 es par 5: par 37, no un par 36 supuesto (#1277).
const BACK9 = [10, 11, 12, 13, 14, 15, 16, 17, 18]
const parMap = Object.fromEntries(BACK9.map((h, i) => [h, i === 0 ? 5 : 4]))
const siMap = Object.fromEntries(BACK9.map((h, i) => [h, i + 1]))
const jugador = (nombre: string, sobrePar: number, hoyos = BACK9) => ({
  id: nombre, nombre, user_id: null, handicap: 0,
  scores: Object.fromEntries(hoyos.map((h, i) => [h, parMap[h] + (i < sobrePar ? 1 : 0)])),
}) as unknown as Jugador
const hcpAMostrar = () => 9
const rondaDe = (jugadores: Jugador[], modo: ModoJuego, formato: FormatoJuego) => ({
  course_name: 'C.G. Los Leones', holes: 9, hoyo_inicio: 10, modo_juego: modo, formato_juego: formato, ronda_libre_jugadores: jugadores,
}) as unknown as RondaLibre

function individual(jugadores: Jugador[], modo: ModoJuego = 'gross', o: { hcp?: Record<string, number>; formato?: FormatoJuego; sinCancha?: boolean } = {}) {
  const { hcp = {}, formato = 'stroke_play', sinCancha } = o
  const pares = sinCancha ? {} : parMap
  const leaderboard = buildLeaderboard({
    jugadores, holes: 9, hoyoInicio: 10, parMap: pares, siMap, courseHcpMap: hcp, modoJuego: modo, formatoJuego: formato, tablaStableford: TABLA_STABLEFORD_OFICIAL,
  })
  return imagenIndividual({ ronda: rondaDe(jugadores, modo, formato), fecha: '30 dic 2026', hcpAMostrar, leaderboard, parMap: pares })
}
const resumen = (i: ReturnType<typeof individual>) => i!.filas.map(f => [f.posicion, f.nombres[0], ...f.valores, f.gana])

describe('imagenIndividual', () => {
  const ana = jugador('Ana', 1), beto = jugador('Beto', 3)

  it('gross: los golpes anotados y el puesto de la tabla', () => {
    const i = individual([beto, ana])
    expect(i!.columnas).toEqual(['Sobre par', 'Gross'])
    expect(resumen(i)).toEqual([['1', 'Ana', '+1', '38', true], ['2', 'Beto', '+3', '40', false]])
    expect(i!.tarjeta).toBeNull()
  })
  it('neto: gana el de la tabla, con HCP, gross y neto', () => {
    const i = individual([ana, beto], 'neto', { hcp: { Ana: 0, Beto: 9 } })
    expect(i!.columnas).toEqual(['HCP', 'Gross', 'Neto'])
    expect(resumen(i)).toEqual([['1', 'Beto', '9', '40', '31', true], ['2', 'Ana', '9', '38', '38', false]])
  })
  it('empate: T1 y ganan los dos', () => {
    expect(resumen(individual([ana, jugador('Beto', 1)])).map(f => [f[0], f.at(-1)])).toEqual([['T1', true], ['T1', true]])
  })
  it('el que no salió no va; con distinta cantidad de hoyos manda el vs par y cada uno dice los suyos', () => {
    const i = individual([ana, jugador('Beto', 1, [10, 11, 12]), jugador('Caro', 0, [])])
    expect(i!.columnas).toEqual(['Hoyos', 'Vs par'])
    expect(i!.filas.map(f => f.nombres[0]).sort()).toEqual(['Ana', 'Beto'])
  })
  it('sin cancha no hay vs par inventado', () => {
    const i = individual([ana], 'gross', { sinCancha: true })
    expect(i!.columnas).toEqual(['Gross'])
    expect(i!.tarjeta!.every(m => m.par == null)).toBe(true)
  })
  it('nadie anotó: no hay imagen', () => {
    expect(individual([jugador('Ana', 0, [])])).toBeNull()
  })
  it('match play: nunca sale por golpes, tampoco cerrado sin el par de la cancha o con otra cantidad de jugadores', () => {
    for (const jugadores of [[ana], [ana, beto], [ana, beto, jugador('Caro', 2)]])
      for (const sinCancha of [true, false]) expect(individual(jugadores, 'gross', { formato: 'match_play', sinCancha })).toBeNull()
  })
  it('uno solo: sin puesto y con su tarjeta', () => {
    const i = individual([ana])!
    expect(i.filas[0].posicion).toBeNull()
    expect(i.tarjeta!.map(m => [m.rotulo, m.par, m.score])).toEqual([['IN', 37, 38]])
  })
})

describe('imagenDelMatch', () => {
  const match = (hoyos: number[], golpesBeto: (i: number) => number) => {
    const jugadores = [
      { ...jugador('Ana', 0), scores: Object.fromEntries(hoyos.map(h => [h, 5])) } as Jugador,
      { ...jugador('Beto', 0), scores: Object.fromEntries(hoyos.map((h, i) => [h, golpesBeto(i)])) } as Jugador,
    ]
    const ronda = rondaDe(jugadores, 'gross', 'match_play')
    return imagenDelMatch({ ronda, fecha: '30 dic', hcpAMostrar, jugadores, match: buildMatchResult(ronda, parMap, siMap, {})! })!
  }
  const lados = (i: ReturnType<typeof match>) => i.duelo!.lados.map(l => [l.nombre, l.ganados, l.adelante])
  it('cada uno en su lado; adelante quien ganó más hoyos, aunque lleve más golpes', () => {
    const i = match(BACK9.slice(0, 6), n => (n === 0 ? 15 : 4))
    expect(i.titulo).toBe('Resultado final')
    expect(i.subtitulo).toBe('Match Play, 9 hoyos')
    expect(i.duelo!.marcador).toBe('4&3')
    expect(lados(i)).toEqual([['Ana', 1, false], ['Beto', 5, true]])
    expect(i.duelo!.lados[0].detalle).toBeNull()
  })
  it('cerrado sin definirse: dice cómo iba, sin ganador', () => {
    const i = match(BACK9.slice(0, 3), n => (n === 0 ? 15 : 4))
    expect(i.titulo).toBe('Sin definir')
    expect(i.duelo!.marcador).toBe('1 UP')
  })
  it('neto: cada uno con su HCP; el plus lleva + y el que no se conoce no inventa nada', () => {
    const jugadores = [jugador('Ana', 1), jugador('Beto', 3)]
    const ronda = rondaDe(jugadores, 'neto', 'match_play')
    const de = (a: number | null, b: number | null) => imagenDelMatch({
      ronda, fecha: '', hcpAMostrar: id => (id === 'Ana' ? a : b), jugadores, match: buildMatchResult(ronda, parMap, siMap, {})!,
    })!.duelo!.lados.map(l => l.detalle)
    expect(de(12, -3)).toEqual(['HCP 12', 'HCP +3'])
    expect(de(12, null)).toEqual(['HCP 12', null])
  })
  it('empatado: AS y nadie adelante', () => {
    const i = match(BACK9, () => 5)
    expect(i.duelo!.marcador).toBe('AS')
    expect(i.duelo!.empates).toBe(9)
    expect(lados(i)).toEqual([['Ana', 0, false], ['Beto', 0, false]])
  })
  it('la tira trae solo los hoyos jugados, en orden de juego, con quién ganó cada uno', () => {
    const i = match(BACK9, n => (n === 1 ? 5 : 4))
    expect(i.duelo!.marcador).toBe('5&3')
    expect(i.duelo!.hoyos).toEqual([{ numero: 10, gana: 'b' }, { numero: 11, gana: null }, ...[12, 13, 14, 15].map(numero => ({ numero, gana: 'b' }))])
  })
})

describe('imagenDeEquipos', () => {
  const equipo = (nombre: string, diff: number, o: Partial<TeamShareRow> = {}): TeamShareRow => ({
    id: nombre, nombre, jugadores: ['Ana Vial', 'Beto Ruiz'], score: 72 + diff, gross: 75 + diff, diff, diffGross: diff + 3, holesPlayed: 18, sinHandicap: false, ...o,
  })
  const imagen = (equipos: TeamShareRow[], modo: ModoJuego = 'gross') =>
    imagenDeEquipos({ ronda: { ...rondaDe([], modo, 'scramble'), holes: 18, hoyo_inicio: 1 }, fecha: '28 nov', equipos })

  it('el empate se decide por vs par, como la tabla', () => {
    expect(imagen([equipo('Uno', -2), equipo('Dos', -2), equipo('Tres', 3)])!.filas.map(f => [f.posicion, f.gana])).toEqual([['T1', true], ['T1', true], ['3', false]])
  })
  it('el de club, sin integrantes, y el de tres o más van con su nombre de equipo; la pareja, con los suyos', () => {
    const filas = imagen([equipo('Andes Norte', -2, { jugadores: [] }), equipo('Los Pumas', 0, { jugadores: ['A', 'B', 'C'] }), equipo('Uno', 3)])!.filas
    expect(filas.map(f => [f.nombres, f.esEquipo])).toEqual([[['Andes Norte'], true], [['Los Pumas'], true], [['Ana Vial', 'Beto Ruiz'], false]])
  })
  it('un equipo solo juega contra el par: sin puesto', () => {
    expect(imagen([equipo('Uno', 4)])!.filas[0].posicion).toBeNull()
  })
  it('el que no anotó no va ni empata con el líder; si ninguno anotó, no hay imagen', () => {
    const vacio = equipo('Vacío', 0, { holesPlayed: 0 })
    expect(imagen([equipo('Uno', 0), vacio])!.filas).toHaveLength(1)
    expect(imagen([vacio])).toBeNull()
  })
  it('neto y a uno le falta el hándicap: nadie gana', () => {
    const i = imagen([equipo('Uno', -8), equipo('Dos', 1, { sinHandicap: true })], 'neto')!
    expect(i.titulo).toBe('Sin ganador neto')
    expect(i.filas.map(f => [f.posicion, f.gana])).toEqual([[null, false], [null, false]])
    expect(i.filas[1].valores.at(-1)).toBe('—')
  })
})

describe('imagenDeMiTarjeta', () => {
  it('a medio jugar no dice «Resultado final»; las marcas salen del par de cada hoyo', () => {
    const i = imagenDeMiTarjeta({
      ronda: rondaDe([], 'gross', 'stroke_play'), fecha: '30 dic', nombre: 'Ana', resultado: { gross: 9, totalPar: 9, golpes: { 10: 4, 11: 5 } }, parMap, puntos: null, modo: 'gross',
    })
    expect(i.titulo).toBe('Mi tarjeta')
    expect(i.filas[0].valores).toEqual(['E', '9'])
    expect(i.tarjeta![0].hoyos.slice(0, 3).map(h => h.marca)).toEqual(['birdie', 'bogey', null])
  })
  it('muestra el gross y el vs par de la pantalla, con los hoyos estimados en la tarjeta', () => {
    const golpes = Object.fromEntries(BACK9.map(h => [h, parMap[h] + 1]))
    const i = imagenDeMiTarjeta({
      ronda: rondaDe([], 'gross', 'stroke_play'), fecha: '30 dic', nombre: 'Ana', parMap, puntos: null, modo: 'gross',
      resultado: { gross: 46, totalPar: 37, golpes },
    })
    expect(i.titulo).toBe('Resultado final')
    expect(i.filas[0].valores).toEqual(['+9', '46'])
    expect(i.tarjeta![0].score).toBe(46)
  })
  it('sin el par de un hoyo jugado no inventa un «sobre par»', () => {
    const i = imagenDeMiTarjeta({
      ronda: rondaDe([], 'gross', 'stroke_play'), fecha: '30 dic', nombre: 'Ana', parMap: { 10: 5 }, puntos: null, modo: 'gross',
      resultado: { gross: 9, totalPar: 9, golpes: { 10: 4, 11: 5 } },
    })
    expect(i.columnas).toEqual(['Gross'])
    expect(i.filas[0].valores).toEqual(['9'])
  })
})
