// src/golf/courses/jugadores-sin-tee.ts
//
// FUENTE ÚNICA de «¿qué aprobados no tienen ningún tee?» y de «¿cuándo eso impide iniciar?». La usan el panel (la
// lista de chequeo y «Para jugar») y la ruta de inicio (`leerParaIniciar`), así que los dos dicen lo mismo.
//
// Sin tee resuelto, el HCP de un torneo WHS neto sale del rating general de la cancha (`ratingsDeLaRondaDelJugador`
// cae a `tournaments.courses`), que no es el del tee que juega: en Hacienda Chicureo blanco el de damas y el de
// varones difieren 7 puntos de rating (78.6/142 vs 71.6/137), unos 8 golpes. WHS 6.1 calcula el Course Handicap con
// el rating y el slope del tee que se juega; sin tee no hay HCP correcto.
//
// Un tee resuelto SIN rating o slope cuenta igual como «sin tee»: el motor (`teeConRatings`) lo salta y cae al mismo
// rating general. En prod, al 18-dic-2026, 0 de las 485 filas de `course_tees` tienen rating o slope en null, pero las
// columnas lo aceptan (sin constraint): el gate no puede depender de eso. Un rating «no creíble» (`ratingEsCreible`)
// NO entra acá: frenaría una cancha entera por un dato que el motor ya maneja con su propio respaldo.

import { inscritoAprobado } from '@/golf/tournament-status'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { modoDeJuego } from '@/golf/core/rules'
import { playerGenderOf, resolvePlayerTee, teeConRatings, type CourseTeeRow } from './resolve-player-tee'

/** Lo que un inscrito de torneo trae para resolver su tee (el suyo, el de su categoría, su género). */
export interface InscritoConTee {
  tee_id?: string | null
  genero?: string | null
  categories?: { default_tee_color?: string | null; gender?: string | null } | null
}

/** El tee que juega el inscrito: el suyo, el de su categoría o el del torneo (`resolvePlayerTee`); null si ninguno. */
export function teeResueltoDelInscrito(
  p: InscritoConTee,
  courseTees: CourseTeeRow[],
  tournamentTeesGlobal: string | null,
): CourseTeeRow | null {
  return resolvePlayerTee({
    playerTeeId: p.tee_id ?? null,
    categoryDefaultTeeColor: p.categories?.default_tee_color ?? null,
    tournamentTeesGlobal,
    courseTees,
    playerGender: playerGenderOf(p),
  }).tee
}

/**
 * El inscrito no tiene un tee que sirva para su HCP: ninguno resuelto, o el resuelto sin rating o slope. Sin tees en la
 * cancha no hay nada que elegir: nunca falta.
 */
export function faltaElTeeDelHcp(p: InscritoConTee, courseTees: CourseTeeRow[], tournamentTeesGlobal: string | null): boolean {
  if (courseTees.length === 0) return false
  return !teeConRatings(teeResueltoDelInscrito(p, courseTees, tournamentTeesGlobal))
}

/** Los aprobados a los que les falta el tee del HCP (`faltaElTeeDelHcp`). */
export function idsSinTee(
  inscritos: ReadonlyArray<InscritoConTee & { id: string; status: string }>,
  courseTees: CourseTeeRow[],
  tournamentTeesGlobal: string | null,
): string[] {
  return inscritos
    .filter((p) => inscritoAprobado(p.status) && faltaElTeeDelHcp(p, courseTees, tournamentTeesGlobal))
    .map((p) => p.id)
}

/**
 * Un sin tee solo informa (gris, no falta ni frena) en un torneo gross: decisión de Juanjo, 18-dic. En neto WHS frena
 * (`elTeeDecideElHcp`); en neto con HCP crudo avisa sin frenar: el tee también decide la tarjeta (par y SI de damas).
 */
export function sinTeeSoloInforma(modoJuego: string | null | undefined): boolean {
  return modoDeJuego(modoJuego) === 'gross'
}

/** El aviso gris de un sin tee en gross: juega con la tarjeta del torneo (sin prometer que el tee no cambia nada). */
export const avisoSinTeeEnGross = (nombres: string) => `Sin tee: ${nombres} · juega con la tarjeta del torneo`

/** El tee decide el HCP que se juega: hándicap WHS (por tee) y modo neto. En gross o con HCP crudo no decide el HCP (sí la tarjeta: par y SI). */
export function elTeeDecideElHcp(hcpCalcMode: string | null | undefined, modoJuego: string | null | undefined): boolean {
  return esModoHcpWhs(hcpCalcMode) && modoDeJuego(modoJuego) === 'neto'
}
