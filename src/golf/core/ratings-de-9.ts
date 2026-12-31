/**
 * Rating de 9 hoyos que PUBLICA un tee, por mitad de la cancha. Módulo puro (sin base de datos): lo usan el motor en vivo
 * (`course-handicap.ts`) y las tarjetas del historial (`tee-resolver.ts`).
 */
import type { MitadDeLaCancha } from '@/golf/core/hoyos-jugados'

/** Lo que un tee publica sobre su rating. Forma común a los dos motores. */
export interface TeeRatings {
  rating: number
  slope: number
  front_course_rating?: number | null
  front_slope_rating?: number | null
  back_course_rating?: number | null
  back_slope_rating?: number | null
}

/**
 * FUENTE ÚNICA de «¿este CR o slope de 9 hoyos está publicado?»: un número finito y > 0. Un 0 de catálogo roto cuenta
 * como no publicado (dividiría por cero en el diferencial y, como CR, no pasa `ratingEsCreible`): se aproxima y avisa.
 */
export function ratingDe9Publicado(valor: number | null | undefined): valor is number {
  return valor != null && Number.isFinite(valor) && valor > 0
}

/**
 * CR y slope de 9 hoyos que el tee PUBLICA para la mitad jugada. FUENTE ÚNICA
 * de "qué columnas de 9 hoyos corresponden": front → front_*, back → back_*.
 * `null` si el tee no publica CR de esa mitad (el caller cae a su aproximación).
 * El slope de 9 que falte se aproxima con el de 18 (WHS), igual que
 * `ratingsDe9DelTee`.
 *
 * Existe porque los finalizadores de ronda libre leían siempre `front_*`: una
 * ronda de 9 desde el 10 calculaba su diferencial con el rating del front 9.
 */
export function ratingsPublicadosDe9(
  tee: Partial<TeeRatings> | null | undefined,
  mitad: MitadDeLaCancha,
): { cr9h: number; slope9h: number } | null {
  if (!tee) return null
  const cr = mitad === 'back' ? tee.back_course_rating : tee.front_course_rating
  const slopeDe9 = mitad === 'back' ? tee.back_slope_rating : tee.front_slope_rating
  const slope = ratingDe9Publicado(slopeDe9) ? slopeDe9 : tee.slope
  if (!ratingDe9Publicado(cr) || !ratingDe9Publicado(slope)) return null
  return { cr9h: cr, slope9h: slope }
}
