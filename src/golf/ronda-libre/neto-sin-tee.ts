/**
 * src/golf/ronda-libre/neto-sin-tee.ts
 *
 * FUENTE ÚNICA de «este jugador no puede jugar neto en esta cancha porque la carta no publica un tee suyo»: un varón con
 * género conocido en una carta que solo tiene el Rojo de damas (56 cartas DAMAS de FedeGolf). Sin su tee, el motor cae al
 * rating genérico de la cancha o al índice crudo, y ninguno es su hándicap de cancha: no se muestra ni se crea la ronda.
 * Lo preguntan la pantalla (para frenar antes) y el servidor (`verificarNetoConTee`). En gross no cambia nada.
 */
import { esTeeRojo, sinTeesParaElGenero } from '@/golf/courses/tee-solo-damas'
import type { FormatoJuego } from '@/golf/core/rules'
import { admiteJugadorSinIndice, type ProblemaDeLaRonda } from './validar-nueva-ronda'

/**
 * ¿No hay hándicap de cancha para él? `tees` = los que se ofrecen en la ronda. El Rojo ELEGIDO a mano se respeta y se mide con la
 * carta de damas (`tee-solo-damas.ts`); sin género conocido no se adivina.
 */
export function sinHcpPorTee(tees: readonly { nombre: string }[], jugador: { genero?: string | null; tees: string | null }): boolean {
  return sinTeesParaElGenero(tees, jugador.genero) && !esTeeRojo(jugador.tees)
}

/**
 * ¿Este jugador necesita hándicap de cancha en una ronda neta? Con índice o HCP a mano, sí. Sin ellos juega solo en gross, salvo donde el juego
 * lo exige de cada uno (`admiteJugadorSinIndice`): ahí el tee que falta se dice antes que el índice, que no lo arregla.
 */
export function juegaConHcp(formato: FormatoJuego, { indice, hcpAMano }: { indice: number | null; hcpAMano: number | null | undefined }): boolean {
  return indice != null || hcpAMano != null || !admiteJugadorSinIndice(formato)
}

/** El título del freno: mientras esté, ningún índice destraba la ronda y la pantalla no los pide. */
export const TITULO_CARTA_DE_DAMAS = 'Carta de damas'

/**
 * «Solo equipos» no pasa por acá: juega con el HCP del club. El neto pide el índice de al menos uno: si en esta carta nadie puede
 * tener hándicap, frena a todos aunque todavía no lo hayan escrito, porque escribirlo no lo arregla.
 */
export function problemaDelNetoSinTee(
  tees: readonly { nombre: string }[],
  /** El creador primero. `conHandicap`: ver `juegaConHcp`; quien juega solo en gross no frena. */
  jugadores: readonly { nombre: string; genero?: string | null; tees: string | null; conHandicap: boolean }[],
  /** Ronda ya creada: ni la cancha ni el modo se pueden cambiar, así que no se ofrecen. */
  yaCreada = false,
): ProblemaDeLaRonda | null {
  const sinTee = jugadores.filter(j => sinHcpPorTee(tees, j))
  const frenados = sinTee.length === jugadores.length ? sinTee : sinTee.filter(j => j.conHandicap)
  if (frenados.length === 0) return null
  const creador = jugadores[0]
  const otros = frenados.filter(j => j !== creador).map(j => j.nombre.trim())
  const quienes = frenados.includes(creador) ? [...otros, 'tú'] : otros
  const queHacer = 'Vuelve a elegir la cancha o juega Gross.'
  const soloElCreador = otros.length === 0
  // El creador solo no se nombra: con el título y la salida basta. Sin salida que ofrecer, hay que decir qué pasa.
  const quePasa = soloElCreador
    ? 'No tienes tee en esta carta.'
    : `${new Intl.ListFormat('es').format(quienes)} no ${quienes.length > 1 ? 'tienen' : 'tiene'} tee en esta carta.`
  return { titulo: TITULO_CARTA_DE_DAMAS, detalle: yaCreada ? quePasa : soloElCreador ? queHacer : `${quePasa} ${queHacer}` }
}
