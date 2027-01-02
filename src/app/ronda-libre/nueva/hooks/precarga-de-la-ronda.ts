import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { UltimaCancha } from './useCreadorDeRonda'

export type Precarga = { ronda: RondaReciente } | { cancha: UltimaCancha } | null

/** Con qué paso abre la pantalla de dos pasos. */
export type Entrada = 'paso1' | 'paso2'

/**
 * Quien trae su última ronda entera ya tiene el paso 1 resuelto: entra directo a los jugadores. Con la cancha sola falta
 * elegir; y la Timba y el Skins no se precargan (quedan en Stroke Play), así que entra por el paso 1 y lo ve.
 */
export function entradaConLaPrecarga(precarga: Precarga): Entrada {
  return precarga && 'ronda' in precarga && precarga.ronda.course_name && !esJuegoConPlata(precarga.ronda.formato_juego) ? 'paso2' : 'paso1'
}

/**
 * Con qué abre «Nueva ronda». La última ronda terminada trae todo (cancha, tee, hoyos, juego, hándicap); la cancha que
 * recuerda el navegador es la última que eligió, aunque no haya terminado esa ronda. Si las dos dicen la misma cancha,
 * va la ronda entera; si la recordada es otra, la eligió después y manda ella, sola; sin ninguna, nada.
 */
export function queSePrecarga(ultimaRonda: RondaReciente | null, ultimaCancha: UltimaCancha | null): Precarga {
  const rondaConCancha = ultimaRonda?.course_id ? ultimaRonda : null
  const esLaMisma = (c: UltimaCancha) => c.id === rondaConCancha?.course_id || c.id === rondaConCancha?.course_id_guardado
  if (rondaConCancha && (!ultimaCancha || esLaMisma(ultimaCancha))) return { ronda: rondaConCancha }
  if (ultimaCancha) return { cancha: ultimaCancha }
  return null
}
