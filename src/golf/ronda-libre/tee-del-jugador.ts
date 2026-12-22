/**
 * src/golf/ronda-libre/tee-del-jugador.ts
 *
 * FUENTE ÚNICA de "¿desde qué tee juega este jugador?" en una ronda libre:
 * el tee propio si lo eligió, si no el de la ronda, si no azul; siempre en
 * minúsculas (así se busca en `course_tees` y se guarda en `tee_color`).
 *
 * Existe porque la expresión `(j.tees || ronda.tees || 'azul').toLowerCase()`
 * estaba copiada en los dos scorers, la vista en vivo y el board; el
 * finalizador individual además guardaba el tee sin normalizar.
 */

import { teeHeredadoPara } from '@/golf/courses/tee-solo-damas'

/**
 * Respaldo de LECTURA para filas guardadas sin tee (rondas antiguas). No es lo
 * que la app preselecciona al crear una ronda: eso es `TEE_SUGERIDO_POR_DEFECTO`
 * en `src/golf/courses/tees-de-recorridos.ts`, y toda ronda nueva se guarda con
 * su tee explícito. Cambiar este valor recalcularía el neto de rondas viejas.
 */
export const TEE_POR_DEFECTO = 'azul'

export function teeDelJugador(
  jugador: { tees?: string | null } | null | undefined,
  ronda: { tees?: string | null } | null | undefined,
): string {
  return (jugador?.tees || ronda?.tees || TEE_POR_DEFECTO).toLowerCase()
}

/**
 * El tee con que se CREA (o se edita) la fila de un jugador: el suyo si lo eligió; si no, el de la ronda, salvo que
 * no exista para su género (el rojo para un varón, `teeHeredadoPara`). null = tiene que elegir el suyo: su tarjeta dice
 * «Elige tee», el formulario no deja crear y el servidor responde 400. Sin género conocido hereda como siempre.
 * `teeDeLaRonda` vacío = el creador todavía no tiene un tee que la cancha publique: nadie hereda nada.
 */
export function teeAlCrear(
  propio: string | null | undefined,
  teeDeLaRonda: string | null | undefined,
  genero: string | null | undefined,
): string | null {
  return propio || teeHeredadoPara(teeDeLaRonda, genero)
}
