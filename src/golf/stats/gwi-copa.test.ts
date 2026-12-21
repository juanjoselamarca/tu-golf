import { describe, expect, it } from 'vitest'
import { gwiDeLaCopa, resultadoDelMatchPendiente, type MatchParaGwiDeCopa } from './gwi-copa'
import { porcentajeDelGwi } from './gwi-porcentaje'

// Casos del mockup aprobado (`gen-borrador.mjs` → CASOS_RY; criterios-aceptacion.md §A). Ventaja = de Junior (A).
const enJuego = (ventajaA: number, hoyosPorJugar: number): MatchParaGwiDeCopa => ({ ventajaA, hoyosPorJugar })
const fin = (resultado: 'A' | 'B' | 'empate'): MatchParaGwiDeCopa => ({ resultado })
const r1a = enJuego(-2, 3), r1f = fin('B')
const r2a = enJuego(0, 4), r2b = enJuego(1, 3), r2f = fin('A'), r2v = enJuego(-1, 1)
const r3 = fin('A')
const r4a = enJuego(0, 1), r4f = fin('empate')
const r5 = fin('B'), r6 = fin('empate')
const r7 = enJuego(0, 9), r7f = fin('B')
const BASE = [r1a, r2a, r3, r4a, r5, r6, r7]
const PRIMERO = [r1f, r2a, r3, r4a, r5, r6, r7]

const ver = (ms: MatchParaGwiDeCopa[], decidida: 'A' | 'B' | 'empate' | null = null) => {
  const g = gwiDeLaCopa(ms, decidida)
  return [g.A, g.empate, g.B]
}

describe('gwiDeLaCopa: números del mockup (CASOS_RY)', () => {
  it('estado base 1½-1½: 21 / 23 / 56', () => expect(ver(BASE)).toEqual([21, 23, 56]))
  it('AS → 1 UP Vidal: 29 / 27 / 44', () => expect(ver([r1a, r2b, r3, r4a, r5, r6, r7])).toEqual([29, 27, 44]))
  it('se da vuelta (Soto 1 UP): 10 / 17 / 73', () => expect(ver([r1a, r2v, r3, r4a, r5, r6, r7])).toEqual([10, 17, 73]))
  it('Senior gana un match (Ross 3&2): 16 / 24 / 60', () => expect(ver(PRIMERO)).toEqual([16, 24, 60]))
  it('match empatado (Pizarro-Navarro): 21 / 17 / 62', () => expect(ver([r1a, r2a, r3, r4f, r5, r6, r7])).toEqual([21, 17, 62]))
  it('antes de ganar la copa, 3-3: 5 / 11 / 84', () => expect(ver([r1a, r2f, r3, r4f, r5, r6, r7f])).toEqual([5, 11, 84]))
  it('Senior gana la copa 4 a 3: 0 / 0 / 100 con la copa decidida', () => {
    expect(ver([r1f, r2f, r3, r4f, r5, r6, r7f], 'B')).toEqual([0, 0, 100])
  })
  it('el comité resta el punto: vuelve a 21 / 23 / 56', () => expect(ver(BASE)).toEqual([21, 23, 56]))
  it('puntos por jugar = lo que valen los pendientes', () => {
    expect(gwiDeLaCopa(BASE).puntosPorJugar).toBe(4)
    expect(gwiDeLaCopa(PRIMERO).puntosPorJugar).toBe(3)
  })
})

// criterios-aceptacion.md §A «Ryder ponderado (×2)»: base = antes de «AS → 1 UP» (Vidal-Soto AS con 4 por jugar).
const x2 = (m: MatchParaGwiDeCopa): MatchParaGwiDeCopa => ({ ...m, valor: 2 })
describe('gwiDeLaCopa: matches que valen 2 (criterios §A)', () => {
  it('todo a 1 (control), 7 en juego, se gana con 4: 21 / 23 / 56', () => expect(ver(BASE)).toEqual([21, 23, 56]))
  it('Reyes-Morales vale 2 (por salir), 8 en juego, se gana con 4½: 33 / 12 / 55', () => {
    expect(ver([r1a, r2a, r3, r4a, r5, r6, x2(r7)])).toEqual([33, 12, 55])
  })
  it('Lamarca-Ross vale 2 (Ross 2 UP, 3 por jugar): 14 / 11 / 75', () => {
    expect(ver([x2(r1a), r2a, r3, r4a, r5, r6, r7])).toEqual([14, 11, 75])
  })
  it('lo anterior y Vidal pasa a 1 UP: 18 / 14 / 68', () => {
    expect(ver([x2(r1a), r2b, r3, r4a, r5, r6, r7])).toEqual([18, 14, 68])
  })
  it('un ×2 decide la copa: Senior gana el ×2 y llega a 4½ de 8 (99 sin oficial, 100 con la copa decidida)', () => {
    // Senior: Muñoz-Herrera ½ (empate), Rojas-Fuentes 1, Castro-Silva ½ (empate), Lamarca-Ross ×2 ganado = 4½.
    // Sin `decidida` el % se recorta a 99 (el resto cae en «empate»); en pantalla ya no se ve: manda la franja.
    const g = gwiDeLaCopa([fin('B'), fin('A'), fin('empate'), fin('A'), fin('B'), fin('empate'), x2(fin('B'))])
    expect(g.puntosPorJugar).toBe(0)
    expect([g.A, g.empate, g.B]).toEqual([0, 1, 99])
    expect(ver([fin('B'), fin('A'), fin('empate'), fin('A'), fin('B'), fin('empate'), x2(fin('B'))], 'B')).toEqual([0, 0, 100])
  })
  it('empate total en la mitad exacta: 4 a 4 de 8 con un ×2 empatado (1 y 1) es la copa empatada', () => {
    const ms = [fin('A'), fin('A'), fin('B'), fin('B'), fin('A'), fin('B'), x2(fin('empate'))]
    expect(ver(ms)).toEqual([0, 100, 0])
    expect(ver(ms, 'empate')).toEqual([0, 100, 0])
  })
  it('un ×2 por jugar reparte su valor: 2 puntos por jugar', () => {
    expect(gwiDeLaCopa([fin('A'), fin('B'), x2(enJuego(0, 18))]).puntosPorJugar).toBe(2)
  })
})

describe('gwiDeLaCopa: bordes', () => {
  it('sin matches pendientes y nadie llega: 0 / 100 / 0 (3½ a 3½ sin decidir aún)', () => {
    const ms = [fin('A'), fin('A'), fin('A'), fin('empate'), fin('B'), fin('B'), fin('B')]
    expect(ver(ms)).toEqual([0, 100, 0])
  })
  it('copa empatada decidida: 0 / 100 / 0', () => {
    const ms = [fin('A'), fin('A'), fin('A'), fin('empate'), fin('B'), fin('B'), fin('B')]
    expect(ver(ms, 'empate')).toEqual([0, 100, 0])
  })
  it('un lado sin forma de ganar da 0 %, el otro nunca 100 % sin decidir', () => {
    // A tiene 4 por cerrar (no oficial) y queda uno en juego: B ya no puede.
    const ms = [fin('A'), fin('A'), fin('A'), fin('A'), enJuego(0, 9), fin('B'), fin('B')]
    const g = gwiDeLaCopa(ms)
    expect(g.B).toBe(0)
    expect(g.A).toBe(99)
  })
  it('una mínima chance se muestra como 1 %, nunca 0 %', () => {
    // B necesita ganar los tres pendientes, y uno va 3 abajo con 3 por jugar (solo puede empatar si gana todos).
    const ms = [fin('A'), fin('A'), fin('A'), fin('B'), enJuego(2, 3), enJuego(2, 3), enJuego(2, 3)]
    const g = gwiDeLaCopa(ms)
    expect(g.probB).toBeGreaterThan(0)
    expect(g.B).toBeGreaterThanOrEqual(1)
    expect(g.A).toBeLessThanOrEqual(99)
  })
  it('respeta el valor de cada match (puntaje personalizado): umbral = mitad + ½', () => {
    // 1 match a 2 + 6 a 1 = 8 puntos, se gana con 4½. A ganó el doble (2) y dos simples (2) = 4: aún no.
    const ms: MatchParaGwiDeCopa[] = [{ valor: 2, resultado: 'A' }, fin('A'), fin('A'), fin('B'), fin('B'), fin('B'), enJuego(0, 9)]
    const g = gwiDeLaCopa(ms)
    expect(g.puntosPorJugar).toBe(1)
    // El pendiente decide: A gana con victoria (5), empate 4½-3½ también A; B gana → 4-4 empate.
    expect(g.probB).toBe(0)
    expect(g.A + g.empate).toBe(100)
    expect(g.A).toBeGreaterThan(50)
  })
  it('datos raros no rompen: NaN y negativos se acotan', () => {
    expect(() => gwiDeLaCopa([enJuego(Number.NaN, -3), enJuego(0, Number.POSITIVE_INFINITY)])).not.toThrow()
    expect(resultadoDelMatchPendiente(Number.NaN, Number.NaN)).toEqual([0, 1, 0])
  })
  it('match cerrado antes del final (dormie y más): la ventaja inalcanzable no se juega', () => {
    expect(resultadoDelMatchPendiente(4, 3)).toEqual([1, 0, 0])
    expect(resultadoDelMatchPendiente(-1, 0)).toEqual([0, 0, 1])
    const [a, t, b] = resultadoDelMatchPendiente(0, 4)
    expect(a).toBeCloseTo(b, 12)
    expect(a + t + b).toBeCloseTo(1, 12)
  })
  it('simetría: espejar todos los matches espeja el GWI', () => {
    const espejo = BASE.map((m) => ('resultado' in m
      ? { resultado: m.resultado === 'A' ? 'B' as const : m.resultado === 'B' ? 'A' as const : 'empate' as const }
      : { ventajaA: -m.ventajaA, hoyosPorJugar: m.hoyosPorJugar }))
    expect(ver(espejo)).toEqual([56, 23, 21])
  })
})

describe('porcentajeDelGwi', () => {
  it('decidido: tal cual', () => { expect(porcentajeDelGwi(1, true)).toBe(100); expect(porcentajeDelGwi(0, true)).toBe(0) })
  it('sin decidir: 0 solo si es imposible; si no, 1..99', () => {
    expect(porcentajeDelGwi(0)).toBe(0)
    expect(porcentajeDelGwi(0.0001)).toBe(1)
    expect(porcentajeDelGwi(0.9999)).toBe(99)
    expect(porcentajeDelGwi(1)).toBe(99)
    expect(porcentajeDelGwi(Number.NaN)).toBe(0)
  })
})
