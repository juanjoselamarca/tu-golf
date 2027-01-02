/**
 * src/golf/ronda-libre/neto-sin-tee.ts
 *
 * FUENTE ÚNICA de «este jugador no puede jugar neto en esta cancha porque la carta no publica un tee suyo»: un varón con
 * género conocido en una carta que solo tiene el Rojo de damas (56 cartas DAMAS de FedeGolf). Sin su tee, el motor cae al
 * rating genérico de la cancha o al índice crudo, y ninguno es su hándicap de cancha: no se muestra ni se crea la ronda.
 * Lo preguntan la pantalla (para frenar antes) y el servidor (`verificarNetoConTee`). En gross no cambia nada.
 */
import { esTeeRojo, sinTeesParaElGenero } from '@/golf/courses/tee-solo-damas'
import type { ProblemaDeLaRonda } from './validar-nueva-ronda'

/**
 * ¿No hay hándicap de cancha para él? `tees` = los que se ofrecen en la ronda. El Rojo ELEGIDO a mano se respeta y se mide con la
 * carta de damas (`tee-solo-damas.ts`); sin género conocido no se adivina.
 */
export function sinHcpPorTee(tees: readonly { nombre: string }[], jugador: { genero?: string | null; tees: string | null }): boolean {
  return sinTeesParaElGenero(tees, jugador.genero) && !esTeeRojo(jugador.tees)
}

/** «Solo equipos» no pasa por acá: juega con el HCP del club. */
export function problemaDelNetoSinTee(
  tees: readonly { nombre: string }[],
  /** El creador primero. `conHandicap`: con índice o HCP a mano; sin él juega gross y no frena. */
  jugadores: readonly { nombre: string; genero?: string | null; tees: string | null; conHandicap: boolean }[],
  /** Ronda ya creada: ni la cancha ni el modo se pueden cambiar, así que no se ofrecen. */
  yaCreada = false,
): ProblemaDeLaRonda | null {
  const quienes = jugadores.flatMap((j, i) => (j.conHandicap && sinHcpPorTee(tees, j) ? [i === 0 ? 'ti' : j.nombre.trim()] : []))
  if (quienes.length === 0) return null
  return {
    titulo: 'Sin tee de varones',
    detalle: `Esta cancha no tiene tee de varones para ${new Intl.ListFormat('es').format(quienes)}.${yaCreada ? '' : ' Elige la cancha de varones o juega gross.'}`,
  }
}
