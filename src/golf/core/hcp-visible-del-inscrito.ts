/**
 * El HCP que el comité ve y escribe de un inscrito de torneo, y su vuelta al índice («escribes uno, sale el otro»,
 * decisión Juanjo 30-nov para el LB Open).
 *
 * - Siempre A 18 HOYOS (regla de producto 12-nov: nunca se muestra un HCP partido en 2), aunque el torneo sea de 9:
 *   la escala de 9 la usa el motor por dentro para repartir golpes.
 * - Con la MISMA cadena del motor (`computePlayerCourseHcp`: tee manual → de la categoría → del torneo, género del
 *   jugador, guardarrail de ratings y, sin rating creíble, el índice redondeado). Nada se resuelve aparte.
 * - Al 100 %: es el hándicap de la cancha del jugador, no el de juego con el porcentaje del torneo.
 *
 * - Contra el MISMO par de 18 que el motor (`parDeLaRondaDelTorneo` con el catálogo de hoyos de la cancha), no contra
 *   `courses.par_total` suelto: si la ficha y el catálogo difieren, el HCP escrito tiene que ser el que reparte el scorer.
 *
 * Lo que se guarda sigue siendo el índice (`players.handicap_at_registration` en un torneo WHS): el HCP escrito se
 * convierte con `indiceQueDaElHandicap` sobre esta misma ida, así la vuelta reproduce exacto el HCP escrito.
 */
import {
  computePlayerCourseHcp,
  computePlayerCourseHcpSinRedondear,
  type PlayerForCourseHcp,
  type TournamentForCourseHcp,
} from './compute-player-course-hcp'
import { indiceQueDaElHandicap } from './indice-desde-course-handicap'
import { parDeLaRondaDelTorneo } from './course-handicap'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

/** Lo que el cálculo necesita del inscrito, sin su índice (es lo que se varía). */
export type InscritoParaHcp = Omit<PlayerForCourseHcp, 'handicap_at_registration'>

/** HOYOS de la escala visible. */
const HOYOS_VISIBLES = 18

/** Catálogo de hoyos de la cancha (`course_holes`): número y par. Vacío = la cancha no lo tiene. */
export type CatalogoDeHoyos = ReadonlyArray<{ numero: number; par: number | null }>

/**
 * El par de 18 hoyos contra el que mide el motor (`parDeLaRondaDelTorneo`): el del catálogo si lo hay; si no, el de la
 * ficha de la cancha. Sin ninguno de los dos no se sabe la escala de sus ratings y no se inventa un número.
 */
function parDe18(torneo: TournamentForCourseHcp, catalogo: CatalogoDeHoyos): number | null {
  const parDeLaFicha = torneo.courses?.par_total ?? null
  if (catalogo.length === 0 && parDeLaFicha == null) return null
  return parDeLaRondaDelTorneo([...catalogo], HOYOS_VISIBLES, parDeLaFicha)
}

/** HCP a 18 hoyos del inscrito con ese índice. `null` si el índice falta o el torneo no trae su cancha. */
export function hcpVisibleDelInscrito(
  indice: number | null,
  inscrito: InscritoParaHcp,
  torneo: TournamentForCourseHcp,
  courseTees: CourseTeeRow[],
  catalogo: CatalogoDeHoyos,
): number | null {
  const par = parDe18(torneo, catalogo)
  if (indice == null || par == null) return null
  // `+ 0`: el redondeo deja «-0» en un plus cercano a cero y la UI lo pintaría con signo.
  return computePlayerCourseHcp({ ...inscrito, handicap_at_registration: indice }, torneo, courseTees, par, HOYOS_VISIBLES) + 0
}

/**
 * Índice (1 decimal) que da ese HCP a 18 hoyos con el tee del inscrito; `null` si ningún índice del rango WHS lo da o
 * el torneo no trae su cancha. Varios índices dan el mismo HCP: se elige el del centro del tramo (ver
 * `indiceQueDaElHandicap`), por eso el índice derivado es aproximado.
 */
export function indiceDesdeHcpVisibleDelInscrito(
  hcp: number,
  inscrito: InscritoParaHcp,
  torneo: TournamentForCourseHcp,
  courseTees: CourseTeeRow[],
  catalogo: CatalogoDeHoyos,
): number | null {
  const par = parDe18(torneo, catalogo)
  if (par == null) return null
  const con = (indice: number) => ({ ...inscrito, handicap_at_registration: indice })
  return indiceQueDaElHandicap(
    hcp,
    (indice) => computePlayerCourseHcp(con(indice), torneo, courseTees, par, HOYOS_VISIBLES),
    (indice) => computePlayerCourseHcpSinRedondear(con(indice), torneo, courseTees, par, HOYOS_VISIBLES),
  )
}
