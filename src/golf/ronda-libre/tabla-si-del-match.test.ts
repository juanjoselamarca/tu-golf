import { describe, it, expect } from 'vitest'
import { canchaDeLaTablaDeSi, conLaTablaDeSi, type MatchParaTablaDeSi } from './tabla-si-del-match'
import { calcularMatchPlay } from '@/golf/formats/match-play'

const VARONES = 'carta-varones'
const DAMAS = 'carta-damas'

// Dos tablas de SI de 18 hoyos que NO coinciden (como pasa entre la carta de varones y la de damas).
const SI_VARONES = [7, 15, 1, 11, 3, 17, 9, 13, 5, 8, 16, 2, 12, 4, 18, 10, 14, 6]
const SI_DAMAS = [3, 13, 5, 9, 1, 15, 11, 17, 7, 4, 14, 6, 10, 2, 16, 12, 18, 8]
const hoyosDeLaRonda = SI_VARONES.map((si, i) => ({ numero: i + 1, par: 4, stroke_index: si }))
const tablaDamas = SI_DAMAS.map((si, i) => ({ numero: i + 1, stroke_index: si }))

const match = (over: Partial<MatchParaTablaDeSi> = {}): MatchParaTablaDeSi => ({
  formato_juego: 'match_play',
  modo_juego: 'neto',
  course_id: VARONES,
  jugadores: [
    { courseHandicap: 14, cartaDelTee: VARONES },
    { courseHandicap: 20, cartaDelTee: DAMAS },
  ],
  ...over,
})

describe('canchaDeLaTablaDeSi', () => {
  it('match play neto, la dama recibe (mayor CH) y juega otra carta → su carta', () => {
    expect(canchaDeLaTablaDeSi(match())).toBe(DAMAS)
  })

  it('recibe el de MAYOR course handicap: si recibe el varón, rige la carta de la ronda', () => {
    expect(canchaDeLaTablaDeSi(match({
      jugadores: [{ courseHandicap: 25, cartaDelTee: VARONES }, { courseHandicap: 20, cartaDelTee: DAMAS }],
    }))).toBeNull()
  })

  it('el orden de los jugadores no cambia quién recibe', () => {
    expect(canchaDeLaTablaDeSi(match({
      jugadores: [{ courseHandicap: 20, cartaDelTee: DAMAS }, { courseHandicap: 14, cartaDelTee: VARONES }],
    }))).toBe(DAMAS)
  })

  it('CH iguales: nadie recibe → null', () => {
    expect(canchaDeLaTablaDeSi(match({
      jugadores: [{ courseHandicap: 18, cartaDelTee: VARONES }, { courseHandicap: 18, cartaDelTee: DAMAS }],
    }))).toBeNull()
  })

  it('gross (o modo sin definir) → null', () => {
    expect(canchaDeLaTablaDeSi(match({ modo_juego: 'gross' }))).toBeNull()
    expect(canchaDeLaTablaDeSi(match({ modo_juego: null }))).toBeNull()
  })

  it('fuera de match play → null', () => {
    expect(canchaDeLaTablaDeSi(match({ formato_juego: 'stroke_play' }))).toBeNull()
    expect(canchaDeLaTablaDeSi(match({ formato_juego: 'stableford' }))).toBeNull()
  })

  it('no son 2 jugadores → null', () => {
    const [a, b] = match().jugadores
    expect(canchaDeLaTablaDeSi(match({ jugadores: [a] }))).toBeNull()
    expect(canchaDeLaTablaDeSi(match({ jugadores: [a, b, { courseHandicap: 30, cartaDelTee: DAMAS }] }))).toBeNull()
  })

  it('la carta del que recibe es la de la ronda, no se sabe, o la ronda no tiene cancha → null', () => {
    expect(canchaDeLaTablaDeSi(match({
      jugadores: [{ courseHandicap: 14, cartaDelTee: DAMAS }, { courseHandicap: 20, cartaDelTee: VARONES }],
    }))).toBeNull()
    expect(canchaDeLaTablaDeSi(match({
      jugadores: [{ courseHandicap: 14, cartaDelTee: VARONES }, { courseHandicap: 20, cartaDelTee: null }],
    }))).toBeNull()
    expect(canchaDeLaTablaDeSi(match({ course_id: null }))).toBeNull()
  })

  it('CH no usable de alguno (como el motor: nadie recibe) → null', () => {
    expect(canchaDeLaTablaDeSi(match({
      jugadores: [{ courseHandicap: null, cartaDelTee: VARONES }, { courseHandicap: 20, cartaDelTee: DAMAS }],
    }))).toBeNull()
    expect(canchaDeLaTablaDeSi(match({
      jugadores: [{ courseHandicap: 14, cartaDelTee: VARONES }, { courseHandicap: Number.NaN, cartaDelTee: DAMAS }],
    }))).toBeNull()
  })
})

describe('conLaTablaDeSi', () => {
  it('reemplaza solo el SI de cada hoyo (por número) y conserva el resto', () => {
    const out = conLaTablaDeSi(hoyosDeLaRonda, tablaDamas)
    expect(out.map(h => h.stroke_index)).toEqual(SI_DAMAS)
    expect(out.map(h => h.par)).toEqual(hoyosDeLaRonda.map(h => h.par))
    expect(out.map(h => h.numero)).toEqual(hoyosDeLaRonda.map(h => h.numero))
    // No muta la entrada.
    expect(hoyosDeLaRonda.map(h => h.stroke_index)).toEqual(SI_VARONES)
  })

  it('todo o nada: si falta un hoyo en la tabla, no mezcla (devuelve los de la ronda)', () => {
    const sinEl7 = tablaDamas.filter(h => h.numero !== 7)
    expect(conLaTablaDeSi(hoyosDeLaRonda, sinEl7).map(h => h.stroke_index)).toEqual(SI_VARONES)
  })

  it('todo o nada: un SI inválido (null, 0) en la tabla tampoco mezcla', () => {
    const conNull = tablaDamas.map(h => (h.numero === 3 ? { ...h, stroke_index: null } : h))
    const conCero = tablaDamas.map(h => (h.numero === 3 ? { ...h, stroke_index: 0 } : h))
    expect(conLaTablaDeSi(hoyosDeLaRonda, conNull).map(h => h.stroke_index)).toEqual(SI_VARONES)
    expect(conLaTablaDeSi(hoyosDeLaRonda, conCero).map(h => h.stroke_index)).toEqual(SI_VARONES)
  })

  it('todo o nada: un SI repetido entre los hoyos de la ronda tampoco mezcla', () => {
    const repetido = tablaDamas.map(h => (h.numero === 3 ? { ...h, stroke_index: SI_DAMAS[0] } : h))
    expect(conLaTablaDeSi(hoyosDeLaRonda, repetido).map(h => h.stroke_index)).toEqual(SI_VARONES)
  })

  it('la tabla puede traer más hoyos que la ronda (ronda de 9 sobre carta de 18)', () => {
    const nueve = hoyosDeLaRonda.slice(0, 9)
    expect(conLaTablaDeSi(nueve, tablaDamas).map(h => h.stroke_index)).toEqual(SI_DAMAS.slice(0, 9))
  })
})

describe('con el motor de match play', () => {
  it('receptora dama con diferencia 6: el 6º golpe cae en el SI 6 de SU tabla (no en el de varones)', () => {
    // Varón CH 14 vs dama CH 20 → la dama recibe 6, en los SI 1..6 de la carta DAMAS.
    const carta = canchaDeLaTablaDeSi(match())
    expect(carta).toBe(DAMAS)
    const hoyos = conLaTablaDeSi(hoyosDeLaRonda, tablaDamas)
    const r = calcularMatchPlay({}, {}, hoyos, { courseHandicapA: 14, courseHandicapB: 20, totalHoles: 18, modo: 'neto' })
    const conGolpe = r.holes.filter(d => d.strokesB > 0).map(d => d.numero)
    const hoyoDelSi = (si: number) => SI_DAMAS.indexOf(si) + 1
    expect(conGolpe.sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6].map(hoyoDelSi).sort((x, y) => x - y))
    expect(r.holes.find(d => d.numero === hoyoDelSi(6))!.strokesB).toBe(1)
    expect(r.holes.find(d => d.numero === hoyoDelSi(7))!.strokesB).toBe(0)
    // Con la tabla de varones el SI 6 es otro hoyo: la diferencia es real.
    expect(SI_VARONES.indexOf(6) + 1).not.toBe(hoyoDelSi(6))
    expect(r.holes.every(d => d.strokesA === 0)).toBe(true)
  })
})
