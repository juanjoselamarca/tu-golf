import { TITULO_REVISA_EL_JUEGO, problemaDeLaRondaDeLaTimba } from '@/golf/ronda-libre/juego-de-ronda-nueva'
import { TITULO_REVISA_EL_SKINS, problemasDeLaRondaDelSkins } from '@/golf/ronda-libre/skins-de-ronda-nueva'
import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'

/** En una cancha de recorridos, los nueves que falta elegir (`nuevesQueFaltan`). */
export function problemaDeNueves(faltan: number): ProblemaDeLaRonda | null {
  if (faltan === 0) return null
  return faltan === 1
    ? { titulo: 'Falta un nueve', detalle: 'Toca el otro nueve que juegan.' }
    : { titulo: 'Faltan los nueves', detalle: 'Tócalos en el orden en que los juegan.' }
}

/**
 * Lo que una Timba o un Skins le piden a la cancha y a los hoyos: se arregla solo en el paso 1. Son las mismas reglas que
 * corren al crear; que se anote en un solo celular no se pregunta acá (lo fija elegir el juego y se ve en el paso 2).
 */
export function problemaDelJuegoConLaCancha(
  juego: 'timba' | 'skins' | null, courseId: string | null, holes: number,
): ProblemaDeLaRonda | null {
  const ronda = { adminMode: true, courseId, holes }
  const detalle = juego === 'timba' ? problemaDeLaRondaDeLaTimba(ronda) : juego === 'skins' ? problemasDeLaRondaDelSkins(ronda)[0] : null
  if (!detalle) return null
  return { titulo: juego === 'timba' ? TITULO_REVISA_EL_JUEGO : TITULO_REVISA_EL_SKINS, detalle, esError: true }
}

/**
 * Los tees de la cancha no llegaron (`useSetupDeCancha`). Sin ellos no se sabe si el tee elegido existe, ni su rating: se
 * crearía una ronda con el HCP de cancha mal. Le gana a lo que falta escribir: es lo único que el jugador no puede completar.
 */
export const TEES_SIN_CARGAR: ProblemaDeLaRonda = { titulo: 'No cargaron los tees', detalle: 'Reintenta o cambia la cancha.', esError: true }

/** Alguien juega desde el Rojo y la carta de damas no se pudo leer (`SetupDeCancha.rojoSinLeer`): sin ella no hay su rating. */
export const ROJO_SIN_LEER: ProblemaDeLaRonda = { titulo: 'No cargó el tee Rojo', detalle: 'Reintenta o elige otro tee.', esError: true }

/** La cancha elegida todavía se está leyendo: sus tees y sus nueves no se saben, así que tampoco se crea. Termina sola. */
export const CARGANDO_LA_CANCHA: ProblemaDeLaRonda = { titulo: 'Cargando la cancha…', detalle: 'Un momento.' }

/** Todo lo que puede impedir crear la ronda, cada uno con su problema o `null`. */
export interface BloqueosDeLaRonda {
  /** Un Skins repetido que espera el permiso (`useRepetirRonda`). */
  repetir: ProblemaDeLaRonda | null
  nueves: ProblemaDeLaRonda | null
  /** `TEES_SIN_CARGAR`, `ROJO_SIN_LEER` o `CARGANDO_LA_CANCHA` */
  tees: ProblemaDeLaRonda | null
  /** Nombres y tees que faltan (`useFormularioDeRonda`). */
  formulario: ProblemaDeLaRonda | null
  /** En neto, un jugador sin tee suyo en la cancha (`problemaDelNetoSinTee`): se sabe antes que su HCP a mano. */
  netoSinTee: ProblemaDeLaRonda | null
  /** «HCP a mano» que no se puede derivar (`conHcpAMano`). */
  hcpAMano: ProblemaDeLaRonda | null
  timba: ProblemaDeLaRonda | null
  skins: ProblemaDeLaRonda | null
  /** El validador de la ronda, el mismo que corre la API (`useCrearRonda`). */
  validador: ProblemaDeLaRonda | null
}

/** El aviso que gana cuando faltan varias cosas: la pantalla muestra uno solo, y el orden es este. */
export function primerBloqueo(b: BloqueosDeLaRonda): ProblemaDeLaRonda | null {
  return b.repetir ?? b.nueves ?? b.tees ?? b.formulario ?? b.netoSinTee ?? b.hcpAMano ?? b.timba ?? b.skins ?? b.validador
}

/**
 * Lo que impide pasar a los jugadores: solo lo que se arregla en el paso 1. Nombres, tees, índices, HCP a mano, reglas del
 * juego contra sus jugadores y el Skins repetido que espera el permiso frenan al crear (`primerBloqueo`), no acá.
 */
export function primerBloqueoDelPaso1(b: Pick<BloqueosDeLaRonda, 'nueves'> & { juegoConLaCancha: ProblemaDeLaRonda | null }): ProblemaDeLaRonda | null {
  return b.nueves ?? b.juegoConLaCancha
}
