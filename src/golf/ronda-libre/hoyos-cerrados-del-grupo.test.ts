import { describe, expect, it } from 'vitest'
import { CONCEDE } from '@/golf/formats/match-play'
import { hoyoCerradoPorElGrupo, hoyosCerradosDeLaRonda, hoyosCerradosPorElGrupo, type TarjetasDelGrupo } from './hoyos-cerrados-del-grupo'

const ORDEN_18 = Array.from({ length: 18 }, (_, i) => i + 1)

function hoyos(desde: number, hasta: number, golpes = 4): Record<string, number> {
  const out: Record<string, number> = {}
  for (let h = desde; h <= hasta; h++) out[String(h)] = golpes
  return out
}

function grupo(over: Partial<TarjetasDelGrupo>): TarjetasDelGrupo {
  return { formato: 'stroke_play', ordenHoyos: ORDEN_18, jugadores: [], scores: {}, equipos: [], ...over }
}

const CUATRO = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]

describe('hoyoCerradoPorElGrupo', () => {
  it('closes a hole only when every card has a number in it', () => {
    const tres = grupo({ jugadores: CUATRO, scores: { a: hoyos(1, 1), b: hoyos(1, 1), c: hoyos(1, 1), d: {} } })
    expect(hoyoCerradoPorElGrupo(tres, 1)).toBe(false)
    const cuatro = grupo({ jugadores: CUATRO, scores: { a: hoyos(1, 1), b: hoyos(1, 1), c: hoyos(1, 1), d: hoyos(1, 1) } })
    expect(hoyoCerradoPorElGrupo(cuatro, 1)).toBe(true)
  })

  it('a retired player does not hold the group back', () => {
    const g = grupo({ jugadores: CUATRO, scores: { a: hoyos(1, 5), b: hoyos(1, 5), c: hoyos(1, 5), d: hoyos(1, 2) }, retiros: { d: 3 } })
    expect(hoyosCerradosPorElGrupo(g)).toBe(5)
  })

  it('a hole the rival conceded in a match is closed without strokes for the winner', () => {
    const g = grupo({ formato: 'match_play', jugadores: [{ id: 'a' }, { id: 'b' }], scores: { a: { 1: 4 }, b: { 1: CONCEDE } } })
    const dado = grupo({ formato: 'match_play', jugadores: [{ id: 'a' }, { id: 'b' }], scores: { a: {}, b: { 1: CONCEDE } } })
    expect(hoyoCerradoPorElGrupo(g, 1)).toBe(true)
    expect(hoyoCerradoPorElGrupo(dado, 1)).toBe(true)
  })

  it('a match decided 4&3 stops counting at 15: the final result covers the rest', () => {
    const g = grupo({ formato: 'match_play', jugadores: [{ id: 'a' }, { id: 'b' }], scores: { a: hoyos(1, 15, 3), b: hoyos(1, 15, 5) } })
    expect(hoyosCerradosPorElGrupo(g)).toBe(15)
  })

  it('a Skins X is a number in the hole', () => {
    const g = grupo({ formato: 'skins', jugadores: [{ id: 'a' }, { id: 'b' }], scores: { a: hoyos(1, 1), b: {} }, fuera: { b: { 1: true } } })
    expect(hoyoCerradoPorElGrupo(g, 1)).toBe(true)
  })

  it('shared ball: every team in play needs its score; a withdrawn team does not count', () => {
    const equipos = [{ id: 'e1', scores: hoyos(1, 4) }, { id: 'e2', scores: hoyos(1, 2) }]
    expect(hoyosCerradosPorElGrupo(grupo({ formato: 'scramble', equipos }))).toBe(2)
    expect(hoyosCerradosPorElGrupo(grupo({ formato: 'scramble', equipos, equiposRetirados: { e2: 3 } }))).toBe(4)
  })

  it('without cards nothing is closed', () => {
    expect(hoyosCerradosPorElGrupo(grupo({}))).toBe(0)
    expect(hoyosCerradosPorElGrupo(grupo({ formato: 'scramble' }))).toBe(0)
  })
})

describe('hoyosCerradosPorElGrupo', () => {
  it('a round that starts on the 10th counts its own holes', () => {
    const orden = [10, 11, 12, 13, 14, 15, 16, 17, 18]
    const g = grupo({ ordenHoyos: orden, jugadores: [{ id: 'a' }, { id: 'b' }], scores: { a: hoyos(10, 12), b: hoyos(10, 12) } })
    expect(hoyosCerradosPorElGrupo(g)).toBe(3)
  })

  it('a hole skipped with the grey par does not count, the ones after it do', () => {
    const g = grupo({ jugadores: [{ id: 'a' }, { id: 'b' }], scores: { a: { ...hoyos(1, 4) }, b: { 1: 4, 2: 4, 4: 4 } } })
    expect(hoyosCerradosPorElGrupo(g)).toBe(3)
    expect(hoyoCerradoPorElGrupo(g, 3)).toBe(false)
  })
})

describe('hoyosCerradosDeLaRonda', () => {
  const ronda = { formato: 'skins', equipos: [], hoyoInicio: 10, holes: 9 }

  it('reads a round as stored: its own holes, the Skins X and a card without scores', () => {
    const jugadores = [
      { id: 'a', scores: hoyos(10, 12) },
      { id: 'b', scores: hoyos(10, 11), fuera_del_hoyo: { 12: true, 3: true } },
    ]
    expect(hoyosCerradosDeLaRonda({ ...ronda, jugadores })).toBe(3)
    expect(hoyosCerradosDeLaRonda({ ...ronda, jugadores: [...jugadores, { id: 'c', scores: null }] })).toBe(0)
  })

  it('a missing holes count means 18', () => {
    const jugadores = [{ id: 'a', scores: hoyos(1, 18) }]
    expect(hoyosCerradosDeLaRonda({ formato: 'stroke_play', equipos: [], hoyoInicio: null, holes: null, jugadores })).toBe(18)
  })
})
