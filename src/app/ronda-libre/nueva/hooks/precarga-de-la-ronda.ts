import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { UltimaCancha } from './useCreadorDeRonda'

export type Precarga = { ronda: RondaReciente } | { cancha: UltimaCancha } | null

/**
 * Con qué abre «Nueva ronda». La última ronda terminada trae todo (cancha, tee, hoyos, juego, hándicap); la cancha que
 * recuerda el navegador es la última que eligió, aunque no haya terminado esa ronda. Si las dos dicen la misma cancha,
 * va la ronda entera; si la recordada es otra, la eligió después y manda ella, sola; sin ninguna, nada.
 */
export function queSePrecarga(ultimaRonda: RondaReciente | null, ultimaCancha: UltimaCancha | null): Precarga {
  const rondaConCancha = ultimaRonda?.course_id ? ultimaRonda : null
  if (rondaConCancha && (!ultimaCancha || ultimaCancha.id === rondaConCancha.course_id)) return { ronda: rondaConCancha }
  if (ultimaCancha) return { cancha: ultimaCancha }
  return null
}
