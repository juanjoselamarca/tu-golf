// Cancha y tee del Padre-Hijo del LB Open (Los Leones, 10-dic-2026), compartidos por los tests del torneo de 9 hoyos
// que sale por el 10: inicio, corrección del hándicap, colocar un inscrito en juego y board.
import type { LegacyHcpContext } from '@/golf/leaderboard/types'

// Cancha de 18 par 71: ida 36, vuelta 35. En la vuelta el 14 es el SI más difícil y el 13 el más fácil.
export const PARES_LEONES = [4, 4, 3, 5, 4, 4, 3, 5, 4, /* vuelta */ 4, 5, 4, 3, 4, 4, 4, 3, 4]
export const SI_LEONES = [1, 3, 5, 7, 9, 11, 13, 15, 17, /* vuelta */ 8, 12, 16, 18, 2, 4, 6, 10, 14]
export const CATALOGO_LEONES = PARES_LEONES.map((par, i) => ({ numero: i + 1, par, stroke_index: SI_LEONES[i] }))

// Tee real de Los Leones (VARONES 75.1/142): publica la ida (37.8/137) y la vuelta (37.3/147).
export const TEE_AZUL_LEONES = {
  id: 'azul', nombre: 'Azules', rating: 75.1, slope: 142, yardaje_total: 7132, genero: 'M',
  front_course_rating: 37.8, front_slope_rating: 137, back_course_rating: 37.3, back_slope_rating: 147,
}
export const CTX_LEONES: LegacyHcpContext = {
  mode: 'whs',
  tees: 'Azules',
  course: { par_total: 71, slope_rating: 142, course_rating: 75.1 },
  courseTees: [TEE_AZUL_LEONES],
  hcpPct: 100, escala: { hoyos: 9, hoyoInicio: 10 },
}

/**
 * Pareja de índices 9 y 24 en scramble (35/15) a 9 hoyos: por la vuelta (par 35, 37.3/147) su hándicap de juego es
 * 6; con los ratings y el par de la ida daría 5. Es el número que delata un camino que mide por la ida.
 */
export const JUEGO_PAREJA_9_24_POR_LA_VUELTA = 6
export const JUEGO_PAREJA_9_24_POR_LA_IDA = 5
