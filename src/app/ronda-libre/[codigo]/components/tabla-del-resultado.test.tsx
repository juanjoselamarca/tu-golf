// La tabla de la ronda cerrada (#1294): totales, primer lugar destacado y la tarjeta al abrir la fila. Reemplaza el
// cuadro ganador: acá viven sus casos (empate, equipo solo, sin hándicap, el que no anotó).
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { IndividualLeaderboard } from './IndividualLeaderboard'
import { TeamLeaderboards } from './TeamLeaderboards'
import { buildLeaderboard } from '@/lib/ronda/leaderboard'
import { rankTeams } from '@/lib/ronda/team-ranking'
import { imagenDeEquipos, imagenIndividual } from '@/lib/ronda/imagen-de-la-ronda'
import { crearHcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import type { Equipo } from '@/lib/ronda/team-ranking'
import type { FormatoJuego, Jugador, ModoJuego, RondaLibre } from '@/types/ronda'

afterEach(cleanup)

const HOYOS = Array.from({ length: 18 }, (_, i) => i + 1)
const parMap = Object.fromEntries(HOYOS.map(h => [h, 4]))
const siMap = Object.fromEntries(HOYOS.map(h => [h, h]))
/** 18 pares más `sobre` golpes repartidos desde el hoyo 1; `hasta`: cuántos hoyos anotó. */
const tarjeta = (sobre: number, hasta = 18) =>
  Object.fromEntries(HOYOS.slice(0, hasta).map(h => [h, 4 + (h <= Math.abs(sobre) ? Math.sign(sobre) : 0)]))
const jugador = (id: string, nombre: string, handicap: number | null, scores: Record<string, number>) =>
  ({ id, nombre, user_id: null, handicap_de_inscripcion: false, handicap, tees: null, scores }) as unknown as Jugador
const laRonda = (formato: FormatoJuego, modo: ModoJuego, jugadores: Jugador[]) => ({
  id: 'r1', codigo: 'ABC123', course_name: 'C.G. Los Leones', course_id: 'c1', tees: 'azul', holes: 18, hoyo_inicio: 1,
  fecha: '2026-12-31', estado: 'finalizada', modo_juego: modo, formato_juego: formato, ronda_libre_jugadores: jugadores,
}) as unknown as RondaLibre

function individual(jugadores: Jugador[], { modo = 'gross' as ModoJuego, formato = 'stroke_play' as FormatoJuego, abierta = null as string | null, destaca = true } = {}) {
  const ronda = laRonda(formato, modo, jugadores)
  const courseHcpMap = Object.fromEntries(jugadores.map(j => [j.id, j.handicap ?? 0]))
  const hcpAMostrar = crearHcpAMostrar(jugadores, courseHcpMap, [], 'todos')
  const leaderboard = buildLeaderboard({
    jugadores, holes: 18, hoyoInicio: 1, parMap, siMap, courseHcpMap, modoJuego: modo, formatoJuego: formato, tablaStableford: TABLA_STABLEFORD_OFICIAL,
  })
  render(
    <IndividualLeaderboard ronda={ronda} leaderboard={leaderboard} isNetoMode={modo === 'neto'} hasCourse parMap={parMap} siMap={siMap}
      courseHcpMap={courseHcpMap} hcpAMostrar={hcpAMostrar} fechaDisplay="31 dic" expanded={abierta} onToggleExpand={() => {}}
      resultado={imagenIndividual({ ronda, fecha: '31 dic', hcpAMostrar, leaderboard, parMap })} destacaAlGanador={destaca} />,
  )
}

const equipo = (id: string, nombre: string, sobre: number, hcp: number | null = null, hasta = 18, origen = 'club') =>
  ({ id, nombre, jugadorIds: [], scores: hasta ? tarjeta(sobre, hasta) : {}, handicap_equipo: hcp, handicap_equipo_juego: hcp, handicap_origen: origen }) as unknown as Equipo

function porEquipos(equipos: Equipo[], { modo = 'gross' as ModoJuego, formato = 'scramble' as FormatoJuego, jugadores = [] as Jugador[], abierta = null as string | null } = {}) {
  const ronda = laRonda(formato, modo, jugadores)
  const ranking = rankTeams({ equipos, jugadores, parMap, siMap, courseHcpMap: {}, holes: 18, hoyoInicio: 1, formato, modo })
  render(
    <TeamLeaderboards ronda={ronda} equipos={equipos} parMap={parMap} siMap={siMap} courseHcpMap={{}} fechaDisplay="31 dic"
      hcpAMostrar={crearHcpAMostrar(jugadores, {}, [], 'todos')} expandedTeam={abierta} onToggleTeam={() => {}}
      resultado={imagenDeEquipos({ ronda, fecha: '31 dic', equipos: ranking })} />,
  )
}

const columnas = () => Array.from(screen.getByTestId('columnas-del-resultado').children, c => c.textContent)
const filas = () => screen.getAllByTestId('fila-del-resultado').map(f =>
  Array.from(f.firstElementChild!.children).filter(c => c.getAttribute('data-testid') !== 'mas-menos' && c.className !== 'sr-only').map(c => c.textContent))
const ganan = () => screen.getAllByTestId('fila-del-resultado').map(f => f.dataset.gana === 'true')

describe('individual cerrada', () => {
  const pedro = jugador('p', 'Pedro', 10, tarjeta(8))
  const juan = jugador('j', 'Juan', 12, tarjeta(12))

  it('neto: HCP, gross y neto en golpes, sin Thru, y el primero destacado', () => {
    individual([pedro, juan], { modo: 'neto' })
    expect(columnas()).toEqual(['Posición', 'Jugador', 'HCP', 'Gross', 'Neto'])
    expect(filas()).toEqual([['1', 'Pedro', '10', '80', '70'], ['2', 'Juan', '12', '84', '72']])
    expect(ganan()).toEqual([true, false])
    expect(screen.queryByText('Empate')).toBeNull()
  })
  it('gross con hándicaps: el neto de apoyo sigue a la vista, bajo el nombre', () => {
    individual([pedro, juan])
    expect(columnas()).toEqual(['Posición', 'Jugador', 'Sobre par', 'Gross'])
    expect(filas()[0]).toEqual(['1', 'PedroHCP 10 · Neto 70', '+8', '80'])
  })
  it('empate: los dos destacados, y lo dice', () => {
    individual([pedro, jugador('q', 'Quena', 10, tarjeta(8))], { modo: 'neto' })
    expect(ganan()).toEqual([true, true])
    expect(filas().map(f => f[0])).toEqual(['T1', 'T1'])
    expect(screen.getByText('Empate')).toBeTruthy()
  })
  it('un inscrito que no anotó no empata con un líder en par: va al final, con guiones y sin tarjeta', () => {
    individual([jugador('a', 'Ana', 0, tarjeta(0)), jugador('b', 'Beto', 0, {})])
    expect(filas()[1]).toEqual(['—', 'Beto', '—', '—'])
    expect(ganan()).toEqual([true, false])
    expect(screen.queryByRole('button', { name: /Beto/ })).toBeNull()
  })
  it('distinta cantidad de hoyos, neto: hoyos de cada uno y el gross bajo el nombre', () => {
    individual([jugador('a', 'Ana', 0, tarjeta(3)), jugador('b', 'Beto', 0, tarjeta(4, 12))], { modo: 'neto' })
    expect(columnas()).toEqual(['Posición', 'Jugador', 'HCP', 'Hoyos', 'Neto'])
    expect(filas()[0]).toEqual(['1', 'AnaGross +3', '0', '18', '+3'])
  })
  it('best ball: es la tabla de apoyo, nadie destacado ni «Empate»', () => {
    individual([pedro, jugador('q', 'Quena', 10, tarjeta(8))], { formato: 'best_ball', destaca: false })
    expect(ganan()).toEqual([false, false])
    expect(screen.queryByText('Empate')).toBeNull()
  })
  it('abierta: hoyo, par y score con su rótulo, y las dos vueltas', () => {
    individual([pedro, juan], { abierta: 'p' })
    const boton = screen.getByRole('button', { name: /Pedro.*Ver tarjeta/ })
    expect(boton.getAttribute('aria-expanded')).toBe('true')
    for (const rotulo of ['Hoyo', 'Par', 'Score']) expect(screen.getAllByText(rotulo)).toHaveLength(2)
    expect(screen.getByText('OUT')).toBeTruthy()
    expect(screen.getByText('IN')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Juan.*Ver tarjeta/ }).getAttribute('aria-expanded')).toBe('false')
  })
  it('nada bajo 13 px, tampoco la tarjeta neta ni la de puntos', () => {
    for (const formato of ['stroke_play', 'stableford'] as const) {
      cleanup()
      individual([pedro, juan], { modo: 'neto', formato, abierta: 'p' })
      const tamanos = Array.from(document.querySelectorAll<HTMLElement>('[style]'))
        .filter(el => Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent?.trim()))
        .map(el => parseFloat(el.style.fontSize)).filter(n => n > 0)
      expect(tamanos.length).toBeGreaterThan(20)
      expect(Math.min(...tamanos)).toBeGreaterThanOrEqual(13)
    }
  })
})

describe('por equipos cerrada', () => {
  it('neto: gross y neto en golpes, HCP del equipo, el ganador destacado', () => {
    porEquipos([equipo('a', 'Los Ross', 1, 8), equipo('b', 'Los Lamarca', 1, 6)], { modo: 'neto' })
    expect(columnas()).toEqual(['Posición', 'Equipo', 'Gross', 'Neto'])
    expect(filas()).toEqual([['1', 'Los RossHCP 8', '73', '65'], ['2', 'Los LamarcaHCP 6', '73', '67']])
    expect(ganan()).toEqual([true, false])
  })
  it('empate en el total: el orden y los puestos de la tabla son los de la imagen', () => {
    // El mismo total con los bogeys en hoyos distintos.
    const atras = equipo('a', 'Atrás', 2)
    const ida = { ...equipo('b', 'Ida', 0), scores: { ...tarjeta(0), 17: 5, 18: 5 } } as Equipo
    for (const orden of [[atras, ida], [ida, atras]]) {
      cleanup()
      porEquipos(orden)
      const ranking = rankTeams({ equipos: orden, jugadores: [], parMap, siMap, courseHcpMap: {}, holes: 18, hoyoInicio: 1, formato: 'scramble', modo: 'gross' })
      const imagen = imagenDeEquipos({ ronda: laRonda('scramble', 'gross', []), fecha: '31 dic', equipos: ranking })!
      expect(filas().map(f => f.slice(0, 2))).toEqual(imagen.filas.map(f => [f.posicion, f.nombres[0]]))
    }
  })
  it('un solo equipo juega contra el par', () => {
    porEquipos([equipo('a', 'Equipo 1', 3)])
    expect(screen.getByText('Contra el par')).toBeTruthy()
    expect(filas()[0]).toEqual(['', 'Equipo 1', '+3', '75'])
  })
  it('empate entre los que anotaron; el que no, al final', () => {
    porEquipos([equipo('a', 'Uno', 0), equipo('b', 'Vacío', 0, null, 0), equipo('c', 'Dos', 0)])
    expect(screen.getByText('Empate')).toBeTruthy()
    expect(ganan()).toEqual([true, true, false])
    expect(filas()[2]).toEqual(['—', 'Vacío', '—', '—'])
  })
  it('cerrada sin el hándicap de un equipo: nadie destacado y dice por qué', () => {
    porEquipos([equipo('a', 'Los Lamarca', 1, 9), equipo('b', 'Los Ross', 1)], { modo: 'neto' })
    expect(screen.getByText('Sin ganador neto (falta un hándicap)')).toBeTruthy()
    expect(ganan()).toEqual([false, false])
    expect(screen.getByText('Sin HCP · gross')).toBeTruthy()
  })
  it('foursome abierta: la tarjeta con el par y quién sale en cada hoyo', () => {
    const jugadores = [jugador('i', 'Ignacio', 5, {}), jugador('m', 'Josefa', 9, {})]
    const par = { ...equipo('a', 'Los Robles', 2, null, 18, 'calculado'), jugadorIds: ['i', 'm'] }
    porEquipos([par, equipo('b', 'Otros', 5, null, 18, 'calculado')], { formato: 'foursome', jugadores, abierta: 'a' })
    expect(screen.getAllByText('Par')).toHaveLength(2)
    expect(screen.getAllByText('Sale')).toHaveLength(2)
    expect(screen.getAllByText('A')).toHaveLength(10) // nueve hoyos y la leyenda
    expect(screen.getAllByText('B')).toHaveLength(10)
  })
})
