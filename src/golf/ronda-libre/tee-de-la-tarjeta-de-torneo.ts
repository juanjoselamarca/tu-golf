/**
 * src/golf/ronda-libre/tee-de-la-tarjeta-de-torneo.ts
 *
 * FUENTE ÚNICA de "¿desde qué tee (y con qué carta) juega este inscrito en la tarjeta de su grupo?" (LB-24).
 *
 * La tarjeta de un grupo de torneo es una ronda libre: cada fila (`ronda_libre_jugadores.tees`) nacía SIN tee y
 * heredaba el tee global del torneo, así que el tee asignado en el panel (o el de su categoría) no llegaba a la
 * cancha. Acá se resuelve con el MISMO resolver del board (`resolvePlayerTee`: manual → categoría → global, con el
 * género) y se devuelve además la carta (`courses.id`) del tee: en match play neto es la tabla de SI del que recibe
 * golpes (LB-22).
 */

import { playerGenderOf, resolvePlayerTee, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { PlayerForCourseHcp } from '@/golf/core/compute-player-course-hcp'

export interface ContextoTeesDelTorneo {
  /** `tournaments.tees`: el tee global. */
  teesDelTorneo: string | null
  /** Tees de la carta del torneo PRIMERO y los de su variante de género después (`getTeesWithGenderVariants`). */
  courseTees: CourseTeeRow[]
  /** Carta (`courses.id`) de cada tee de `courseTees`, por id del tee. */
  cartaPorTee: ReadonlyMap<string, string>
}

export interface TeeDeLaTarjeta {
  /** Nombre del tee en minúsculas (como lo busca `teeDelJugador` / `resolverCourseData`). */
  nombre: string
  /** Carta del tee, o null si no se sabe. */
  carta: string | null
}

type InscritoParaTee = Pick<PlayerForCourseHcp, 'tee_id' | 'categories' | 'genero'>

/** El tee resuelto del inscrito, o null si ningún eslabón resuelve (la fila hereda el tee de la ronda, como antes). */
export function teeDeLaTarjetaDeTorneo(player: InscritoParaTee, ctx: ContextoTeesDelTorneo): TeeDeLaTarjeta | null {
  const { tee } = resolvePlayerTee({
    playerTeeId: player.tee_id ?? null,
    categoryDefaultTeeColor: player.categories?.default_tee_color ?? null,
    tournamentTeesGlobal: ctx.teesDelTorneo,
    courseTees: ctx.courseTees,
    playerGender: playerGenderOf(player),
  })
  if (!tee?.nombre) return null
  return { nombre: tee.nombre.toLowerCase(), carta: ctx.cartaPorTee.get(tee.id) ?? null }
}
