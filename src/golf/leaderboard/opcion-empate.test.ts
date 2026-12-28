import { describe, it, expect } from 'vitest'
import { rankEntries, type RankingMode } from './rank-entries'
import { rankTeamsWithCountback } from './team-tiebreak'
import { etiquetasPorClaveDeEmpate, hayDesempatados } from '../core/posiciones'
import type { Desempate } from '../core/desempate'
import type { LeaderboardEntry } from './types'

/** Tarjeta de `n` hoyos con el mismo valor, salvo los hoyos de `cambios` (1-indexed). */
const tarjeta = (n: number, base: number, cambios: Record<number, number> = {}) =>
  Array.from({ length: n }, (_, i) => cambios[i + 1] ?? base)
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

function entry(id: string, name: string, scores: number[], over: Partial<LeaderboardEntry> = {}): LeaderboardEntry {
  return {
    id, name, handicap: 0, scores, netScores: scores, stablefordScores: scores,
    grossTotal: suma(scores), netTotal: suma(scores), stablefordTotal: suma(scores),
    holesPlayed: scores.length, parPlayed: scores.length * 4, status: 'finished',
    ...over,
  } as LeaderboardEntry
}

function tabla(entries: LeaderboardEntry[], mode: RankingMode, desempate: Desempate) {
  const holes = entries[0].scores.length
  const { players, order } = rankEntries(entries, mode, { parTotal: holes * 4, formatoJuego: mode === 'stableford' ? 'stableford' : 'stroke_play', desempate })
  const etiquetas = etiquetasPorClaveDeEmpate(players, (p) => p.claveEmpate)
  return { filas: players.map((p, i) => `${etiquetas[i]} ${p.name}`), players, order }
}

describe.each([18, 9])('empate en el individual, %i hoyos', (n) => {
  // Mismo total: Zoe hizo el 5 al principio y el 3 al final; Ana, al revés. En golpes gana Zoe el countback; en puntos, Ana.
  const zoe = entry('z', 'Zoe', tarjeta(n, 4, { 1: 5, [n]: 3 }))
  const ana = entry('a', 'Ana', tarjeta(n, 4, { 1: 3, [n]: 5 }))
  const leo = entry('l', 'Leo', tarjeta(n, 5))

  it.each(['gross', 'neto'] as const)('%s: por defecto quedan empatados; con la opción, el countback los separa', (mode) => {
    expect(tabla([zoe, ana, leo], mode, 'empate').filas).toEqual(['T1 Ana', 'T1 Zoe', '3 Leo'])
    expect(tabla([zoe, ana, leo], mode, 'ultimos_hoyos').filas).toEqual(['1 Zoe (desempate)', '2 Ana (desempate)', '3 Leo'])
  })

  it('stableford: por defecto empatan; con la opción gana el que suma más puntos al final', () => {
    const cero = entry('l', 'Leo', tarjeta(n, 1))
    expect(tabla([zoe, ana, cero], 'stableford', 'empate').filas).toEqual(['T1 Ana', 'T1 Zoe', '3 Leo'])
    expect(tabla([zoe, ana, cero], 'stableford', 'ultimos_hoyos').filas).toEqual(['1 Ana (desempate)', '2 Zoe (desempate)', '3 Leo'])
  })

  it('triple empate: los tres comparten el lugar y el siguiente es 4', () => {
    const eva = entry('e', 'Eva', tarjeta(n, 4))
    expect(tabla([zoe, leo, eva, ana], 'gross', 'empate').filas).toEqual(['T1 Ana', 'T1 Eva', 'T1 Zoe', '4 Leo'])
    expect(tabla([zoe, leo, eva, ana], 'gross', 'ultimos_hoyos').filas.map((f) => f[0])).toEqual(['1', '2', '3', '4'])
  })
})

describe('orden entre empatados', () => {
  it('no depende del orden en que llegan de la base, y `order` sigue apuntando al entry', () => {
    const a1 = entry('1', 'Ana', tarjeta(18, 4))
    const a2 = entry('2', 'Ana', tarjeta(18, 4))
    const b = entry('3', 'Beto', tarjeta(18, 4))
    for (const llegada of [[a1, a2, b], [b, a2, a1], [a2, b, a1]]) {
      const { players, order } = tabla(llegada, 'gross', 'empate')
      expect(players.map((p) => p.id)).toEqual(['1', '2', '3'])
      expect(order.map((i) => llegada[i].id)).toEqual(['1', '2', '3'])
    }
  })

  it('en cancha sigue arriba el que lleva más hoyos', () => {
    const terminado = entry('t', 'Zoe', tarjeta(18, 4))
    const enCancha = entry('c', 'Ana', [...tarjeta(5, 4), ...Array(13).fill(null)] as number[], { holesPlayed: 5, parPlayed: 20, grossTotal: 20 })
    expect(tabla([enCancha, terminado], 'gross', 'empate').filas).toEqual(['T1 Zoe', 'T1 Ana'])
  })
})

describe.each([18, 9])('empate en equipos, %i hoyos', (n) => {
  const equipo = (id: string, nombre: string, holes: number[]) => ({ id, nombre, holes })
  const rojos = equipo('r', 'Rojos', tarjeta(n, 4, { 1: 5, [n]: 3 }))
  const azules = equipo('a', 'Azules', tarjeta(n, 4, { 1: 3, [n]: 5 }))
  const verdes = equipo('v', 'Verdes', tarjeta(n, 5))
  const filas = (desempate: Desempate, mode: 'lower_wins' | 'higher_wins' = 'lower_wins') => {
    const r = rankTeamsWithCountback([rojos, verdes, azules], {
      mode, desempate, identidad: (t) => t, primaryScore: (t) => suma(t.holes), holeScores: (t) => t.holes, holesPlayed: (t) => t.holes.length,
    })
    const e = etiquetasPorClaveDeEmpate(r, (t) => t.claveEmpate)
    return r.map((t, i) => `${e[i]} ${t.nombre}`)
  }

  it('por defecto comparten el lugar; con la opción se desempata', () => {
    expect(filas('empate')).toEqual(['T1 Azules', 'T1 Rojos', '3 Verdes'])
    expect(filas('ultimos_hoyos')).toEqual(['1 Rojos', '2 Azules', '3 Verdes'])
    expect(filas('empate', 'higher_wins')).toEqual(['1 Verdes', 'T2 Azules', 'T2 Rojos'])
    expect(filas('ultimos_hoyos', 'higher_wins')).toEqual(['1 Verdes', '2 Azules', '3 Rojos'])
  })
})

describe('hayDesempatados', () => {
  it('solo cuando el countback separó a dos con el mismo resultado', () => {
    const f = (...claves: (string | null | undefined)[]) => claves.map((claveEmpate) => ({ claveEmpate }))
    expect(hayDesempatados(f('0#0', '0#1', '1#0'))).toBe(true)
    expect(hayDesempatados(f('0#0', '0#0', '1#0'))).toBe(false)
    expect(hayDesempatados(f('0#0', '1#1', null, undefined))).toBe(false)
    expect(hayDesempatados([])).toBe(false)
  })
})
