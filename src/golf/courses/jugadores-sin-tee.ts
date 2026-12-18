// src/golf/courses/jugadores-sin-tee.ts
//
// FUENTE ÚNICA de «¿qué aprobados no tienen ningún tee?» y de «¿cuándo eso impide iniciar?». La usan el panel (la
// lista de chequeo y «Para jugar») y la ruta de inicio (`leerParaIniciar`), así que los dos dicen lo mismo.
//
// Sin tee resuelto, el HCP de un torneo WHS neto sale del rating general de la cancha (`ratingsDeLaRondaDelJugador`
// cae a `tournaments.courses`), que no es el del tee que juega: en Hacienda Chicureo blanco el de damas y el de
// varones difieren 7 puntos de rating (78.6/142 vs 71.6/137), unos 8 golpes. WHS 6.1 calcula el Course Handicap con
// el rating y el slope del tee que se juega; sin tee no hay HCP correcto.

import { inscritoAprobado } from '@/golf/tournament-status'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { modoDeJuego } from '@/golf/core/rules'
import { playerGenderOf, resolvePlayerTee, type CourseTeeRow } from './resolve-player-tee'

export interface InscritoParaTee {
  id: string
  status: string
  tee_id?: string | null
  genero?: string | null
  categories?: { default_tee_color?: string | null; gender?: string | null } | null
}

/**
 * Aprobados a los que ningún tee les calza: ni el propio, ni el de su categoría, ni el del torneo (`resolvePlayerTee`,
 * el mismo resolver del motor). Sin tees en la cancha no hay nada que elegir: nadie falta.
 */
export function idsSinTee(
  inscritos: ReadonlyArray<InscritoParaTee>,
  courseTees: CourseTeeRow[],
  tournamentTeesGlobal: string | null,
): string[] {
  if (courseTees.length === 0) return []
  return inscritos
    .filter((p) => inscritoAprobado(p.status))
    .filter((p) => resolvePlayerTee({
      playerTeeId: p.tee_id ?? null,
      categoryDefaultTeeColor: p.categories?.default_tee_color ?? null,
      tournamentTeesGlobal,
      courseTees,
      playerGender: playerGenderOf(p),
    }).tee == null)
    .map((p) => p.id)
}

/** El tee decide el HCP que se juega: hándicap WHS (por tee) y modo neto. En gross o con HCP crudo, no cambia nada. */
export function elTeeDecideElHcp(hcpCalcMode: string | null | undefined, modoJuego: string | null | undefined): boolean {
  return esModoHcpWhs(hcpCalcMode) && modoDeJuego(modoJuego) === 'neto'
}
