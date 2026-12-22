import { describe, expect, it } from 'vitest'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import { hoyosDelMatchEnVivo } from '@/lib/data/tournaments/match-en-vivo'
import { matchDeLaRonda } from '@/golf/ronda-libre/match-de-la-ronda'
import { BASE, conValor, copaCon, LADOS, match, r1, r1f, r2, r2b, r3, r4, r4f, r5, r6, r7 } from './__fixtures__/copa-del-mockup'
import {
  cambioDelMatch, copaDecidida, gwiDeLaCopaEnVivo, huellaDeLaCopa, matchParaGwi, tiraDelPunto, transicionDeLaCopa, ventajaDelLadoA,
} from './transiciones-de-la-copa'

const gwi = (c: CopaEnVivo) => { const g = gwiDeLaCopaEnVivo(c); return g && [g.A, g.empate, g.B] }

describe('GWI de la copa en vivo (desde la tabla real)', () => {
  it('estado base: 21 / 23 / 56 y 4 puntos por jugar', () => {
    expect(gwi(copaCon(BASE))).toEqual([21, 23, 56])
    expect(gwiDeLaCopaEnVivo(copaCon(BASE))?.puntosPorJugar).toBe(4)
  })
  it('AS → 1 UP Vidal: 29 / 27 / 44', () => expect(gwi(copaCon([r1, r2b, r3, r4, r5, r6, r7]))).toEqual([29, 27, 44]))
  it('×2 (criterios §A): Reyes-Morales vale 2 → 33 / 12 / 55; Lamarca-Ross vale 2 → 14 / 11 / 75; y Vidal 1 UP → 18 / 14 / 68', () => {
    expect(gwi(copaCon([r1, r2, r3, r4, r5, r6, conValor(r7, 2)]))).toEqual([33, 12, 55])
    expect(gwi(copaCon([conValor(r1, 2), r2, r3, r4, r5, r6, r7]))).toEqual([14, 11, 75])
    expect(gwi(copaCon([conValor(r1, 2), r2b, r3, r4, r5, r6, r7]))).toEqual([18, 14, 68])
  })
  it('sin marcador o con datos rotos: null (la tabla sigue), nunca lanza', () => {
    expect(gwiDeLaCopaEnVivo({ ...copaCon(BASE), marcador: null })).toBeNull()
    const roto = { ...copaCon(BASE), matches: [{ ...r1, hoyos: undefined }] } as unknown as CopaEnVivo
    expect(() => gwiDeLaCopaEnVivo(roto)).not.toThrow()
    expect(gwiDeLaCopaEnVivo(roto)).toBeNull()
  })
  it('ventaja del lado A y match para el GWI', () => {
    expect(ventajaDelLadoA(r1)).toBe(-2)
    expect(ventajaDelLadoA(r2b)).toBe(1)
    expect(ventajaDelLadoA(r2)).toBe(0)
    expect(matchParaGwi(r1)).toEqual({ valor: 1, ventajaA: -2, hoyosPorJugar: 3 })
    expect(matchParaGwi(r7)).toEqual({ valor: 1, ventajaA: 0, hoyosPorJugar: 9 })
    expect(matchParaGwi(r6)).toEqual({ valor: 1, resultado: 'empate' })
    expect(matchParaGwi({ ...r1f, estado: 'por_cerrar' })).toEqual({ valor: 1, resultado: 'B' })
  })
})

describe('cambioDelMatch', () => {
  it('un hoyo más es jugada; cerrar la tarjeta es cierre; lo demás, corrección', () => {
    expect(cambioDelMatch(r2, r2b)).toBe('jugada')
    expect(cambioDelMatch({ ...r1f, estado: 'por_cerrar' }, r1f)).toBe('cierre')
    expect(cambioDelMatch(r1f, r1)).toBe('correccion')
    expect(cambioDelMatch(r2, { ...r2, marcador: '1 UP', lider: 'a' })).toBe('correccion')
    expect(cambioDelMatch(r2, r2)).toBeNull()
    expect(cambioDelMatch(undefined, r2)).toBeNull()
  })
})

describe('tiraDelPunto (SPEC §7)', () => {
  it('valor 1, 2 y 3 del ganador', () => {
    expect(tiraDelPunto(r1f, LADOS)).toEqual({ id: 'm1', texto: 'Punto Senior · Ross gana 3&2 a Lamarca', color: 'var(--copa-b)' })
    expect(tiraDelPunto(conValor(r1f, 2), LADOS).texto).toBe('2 puntos Senior · Ross gana 3&2 a Lamarca')
    expect(tiraDelPunto(conValor(r1f, 3), LADOS).texto).toBe('3 puntos Senior · Ross gana 3&2 a Lamarca')
  })
  it('empate de valor 1, 2 y 3: medio, 1 y 1½ para cada uno, en dorado', () => {
    expect(tiraDelPunto(r4f, LADOS)).toEqual({ id: 'm4', texto: 'Medio punto para cada uno · Pizarro y Navarro empatan', color: 'var(--trofeo)' })
    expect(tiraDelPunto(conValor(r4f, 2), LADOS).texto).toBe('1 punto para cada uno · Pizarro y Navarro empatan')
    expect(tiraDelPunto(conValor(r4f, 3), LADOS).texto).toBe('1½ puntos para cada uno · Pizarro y Navarro empatan')
  })
})

describe('transicionDeLaCopa', () => {
  it('un hoyo sin punto: destella la fila del que va arriba, sin tira, el GWI corre', () => {
    const t = transicionDeLaCopa(copaCon(BASE), copaCon([r1, r2b, r3, r4, r5, r6, r7]))
    expect(t).toEqual({ destellos: { m2: 'ev-destello-a' }, tiras: [], copa: null, gwiCorre: true })
  })
  it('un hoyo que deja el match AS destella en dorado', () => {
    const t = transicionDeLaCopa(copaCon([r1, r2b, r3, r4, r5, r6, r7]), copaCon([r1, { ...r2, jugados: 7 }, r3, r4, r5, r6, r7]))
    expect(t.destellos).toEqual({ m2: 'ev-destello-oro' })
  })
  it('un punto: la fila se asienta con el tinte del ganador y sale la tira', () => {
    const t = transicionDeLaCopa(copaCon(BASE), copaCon([r1f, r2, r3, r4, r5, r6, r7], { A: 1.5, B: 2.5 }))
    expect(t.destellos).toEqual({ m1: 'ev-cierre-b' })
    expect(t.tiras.map((x) => x.texto)).toEqual(['Punto Senior · Ross gana 3&2 a Lamarca'])
    expect(t.copa).toBeNull()
  })
  it('cambios simultáneos: dos filas y dos tiras en la misma actualización', () => {
    const t = transicionDeLaCopa(copaCon(BASE), copaCon([r1f, r2b, r3, r4f, r5, r6, r7], { A: 2, B: 3 }))
    expect(t.destellos).toEqual({ m1: 'ev-cierre-b', m2: 'ev-destello-a', m4: 'ev-cierre-oro' })
    expect(t.tiras.map((x) => x.id)).toEqual(['m1', 'm4'])
  })
  it('corrección del comité: sin destello, sin tira, sin cifras que corren', () => {
    const t = transicionDeLaCopa(copaCon([r1f, r2, r3, r4, r5, r6, r7], { A: 1.5, B: 2.5 }), copaCon(BASE))
    expect(t).toEqual({ destellos: {}, tiras: [], copa: null, gwiCorre: false })
  })
  it('la copa decidida con una jugada se celebra y reemplaza a la tira', () => {
    const antes = copaCon([r1, r2, r3, r4f, r5, r6, match('m7', 'Pablo Reyes', 'Tomás Morales', 'cerrado', '2&1', 'b', 8)], { A: 2, B: 3 })
    // (fixture: 3-3 con Lamarca-Ross en juego; Ross gana 3&2 y Senior llega a 4)
    const ahora = copaCon([r1f, r2, r3, r4f, r5, r6, antes.matches[6]], { A: 2, B: 4 }, 'B')
    const t = transicionDeLaCopa(antes, ahora)
    expect(t.copa).toBe('B')
    expect(t.tiras).toEqual([])
    expect(t.destellos).toEqual({ m1: 'ev-cierre-b' })
  })
  it('la copa que queda decidida por una corrección no se celebra', () => {
    const antes = copaCon([r1, r2, r3, r4, r5, r6, r7])
    const ahora = copaCon([{ ...r1, marcador: '3&2', estado: 'cerrado' }, r2, r3, r4, r5, r6, r7], { A: 1.5, B: 4 }, 'B')
    expect(transicionDeLaCopa(antes, ahora).copa).toBeNull()
  })
  it('virtual primero (lo que llegue primero) y después oficial: se celebra una sola vez', () => {
    const antes = copaCon(BASE)
    const virtual = copaCon([{ ...r1f, estado: 'por_cerrar' }, r2, r3, r4, r5, r6, r7], { A: 1.5, B: 1.5 }, null, 'B')
    expect(transicionDeLaCopa(antes, virtual).copa).toBe('B')
    const oficial = copaCon([r1f, r2, r3, r4, r5, r6, r7], { A: 1.5, B: 2.5 }, 'B')
    const t = transicionDeLaCopa(virtual, oficial)
    expect(t.copa).toBeNull()
    expect(t.destellos).toEqual({})
  })
  it('cerrar la tarjeta que decide la copa (por cerrar → cerrado) la celebra sin destellar', () => {
    const antes = copaCon([{ ...r1f, estado: 'por_cerrar' }, r2, r3, r4, r5, r6, r7])
    const ahora = copaCon([r1f, r2, r3, r4, r5, r6, r7], { A: 1.5, B: 2.5 }, 'B')
    const t = transicionDeLaCopa(antes, ahora)
    expect(t).toEqual({ destellos: {}, tiras: [], copa: 'B', gwiCorre: false })
  })
  it('copa empatada: se celebra como empate', () => {
    const antes = copaCon([r1, r2, r3, r4, r5, r6, r7])
    const ahora = copaCon([r1f, r2, r3, r4, r5, r6, r7], { A: 3.5, B: 3.5 }, 'empate')
    expect(transicionDeLaCopa(antes, ahora).copa).toBe('empate')
  })
  it('datos rotos: sin transición, nunca lanza', () => {
    const roto = { ...copaCon(BASE), matches: null } as unknown as CopaEnVivo
    expect(() => transicionDeLaCopa(copaCon(BASE), roto)).not.toThrow()
    expect(transicionDeLaCopa(copaCon(BASE), roto).destellos).toEqual({})
  })
})

describe('huellaDeLaCopa y copaDecidida', () => {
  it('la misma tabla con otra identidad tiene la misma huella; un hoyo más la cambia', () => {
    expect(huellaDeLaCopa(copaCon(BASE))).toBe(huellaDeLaCopa(copaCon(BASE.map((m) => ({ ...m })))))
    expect(huellaDeLaCopa(copaCon(BASE))).not.toBe(huellaDeLaCopa(copaCon([r1, r2b, r3, r4, r5, r6, r7])))
  })
  it('decidida o virtual, lo que haya', () => {
    expect(copaDecidida(copaCon(BASE))).toBeNull()
    expect(copaDecidida(copaCon(BASE, undefined, null, 'A'))).toBe('A')
    expect(copaDecidida(copaCon(BASE, undefined, 'empate'))).toBe('empate')
  })
})

describe('GWI: los hoyos por jugar salen de TODOS los hoyos del match, no de los jugados (revisión Fable #1087)', () => {
  it('salida por el 10, a 9 hoyos, con 2 jugados: el motor trae del 10 al 18 y quedan 7 por jugar', () => {
    const cancha = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
    const resultado = matchDeLaRonda({
      ronda: { formato_juego: 'match_play', holes: 9, modo_juego: 'neto', hoyo_inicio: 10, ronda_libre_jugadores: [{ id: 'p1', nombre: 'Ana' }, { id: 'p2', nombre: 'Beto' }] },
      scoresPorJugador: { p1: { 10: 3, 11: 4 }, p2: { 10: 4, 11: 4 } },
      hoyos: cancha,
      courseHcpPorJugador: { p1: 0, p2: 0 },
    })!
    expect(resultado.holes.map((h) => h.numero)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
    expect(resultado.holesPlayed).toBe(2)
    const enVivo = { ...match('m1', 'Ana', 'Beto', 'en_juego', '1 UP', 'a', 2), hoyos: hoyosDelMatchEnVivo(resultado.holes) }
    expect(matchParaGwi(enVivo)).toEqual({ valor: 1, ventajaA: 1, hoyosPorJugar: 7 })
  })
})
