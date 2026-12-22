// La copa del mockup aprobado (CASOS_RY de gen-borrador.mjs, criterios §A): la usan los tests de las transiciones
// de la copa y los de CopaRyder en vivo.
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'

// 7 matches a 9 hoyos, Junior (A) vs Senior (B), 1½-1½.
export const HOYOS = Array.from({ length: 9 }, (_, i) => ({
  numero: i + 1, par: 4, golpesA: null, golpesB: null, recibeA: 0, recibeB: 0, resultado: 'not_played' as const, estado: 0, trasElCierre: false,
}))
type Estado = MatchEnVivo['estado']
export const match = (id: string, a: string, b: string, estado: Estado, marcador: string, lider: 'a' | 'b' | null, jugados: number, valor = 1): MatchEnVivo => ({
  id, grupo: id, a: { nombre: a, lado: 'A' }, b: { nombre: b, lado: 'B' }, estado, marcador, lider, jugados, hoyos: HOYOS, valor,
})
export const LADOS = { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } }
export type Resultado = LadoDeCopa | 'empate' | null
export const copaCon = (matches: MatchEnVivo[], oficial = { A: 1.5, B: 1.5 }, decidida: Resultado = null, virtual: Resultado = null): CopaEnVivo => ({
  lados: LADOS, sinMarcador: [], matches,
  marcador: {
    oficial, proyectado: oficial, cerrados: 0, porCerrar: 0, enJuego: 0, sinEmpezar: 0, sinTerminar: 0,
    puntosEnJuego: 7, puntosParaGanar: 4, decidida, virtual,
  },
})

export const r1 = match('m1', 'Tomás Lamarca', 'Cristián Ross', 'en_juego', '2 UP', 'b', 6)
export const r1f = match('m1', 'Tomás Lamarca', 'Cristián Ross', 'cerrado', '3&2', 'b', 7)
export const r2 = match('m2', 'Pedro Vidal', 'Luis Soto', 'en_juego', 'AS', null, 5)
export const r2b = match('m2', 'Pedro Vidal', 'Luis Soto', 'en_juego', '1 UP', 'a', 6)
export const r3 = match('m3', 'Ana Muñoz', 'José Herrera', 'cerrado', '2&1', 'a', 8)
export const r4 = match('m4', 'Raúl Pizarro', 'Iván Navarro', 'en_juego', 'AS', null, 8)
export const r4f = match('m4', 'Raúl Pizarro', 'Iván Navarro', 'cerrado', 'AS', null, 9)
export const r5 = match('m5', 'Juan Rojas', 'Diego Fuentes', 'cerrado', '1 UP', 'b', 9)
export const r6 = match('m6', 'Felipe Castro', 'Mario Silva', 'cerrado', 'AS', null, 9)
export const r7 = match('m7', 'Pablo Reyes', 'Tomás Morales', 'sin_empezar', '', null, 0)
export const BASE = [r1, r2, r3, r4, r5, r6, r7]
export const conValor = (m: MatchEnVivo, valor: number): MatchEnVivo => ({ ...m, valor })
