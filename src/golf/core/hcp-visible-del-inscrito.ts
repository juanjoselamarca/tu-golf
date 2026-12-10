/**
 * El HCP que el comité ve y escribe de un inscrito de torneo, y su vuelta al índice («escribes uno, sale el otro»,
 * decisión Juanjo 30-nov para el LB Open).
 *
 * - En la escala del torneo (`escalaDelHcpVisible`): A 18 HOYOS por regla general (12-nov: nunca un HCP partido en 2,
 *   aunque el torneo sea de 9); en las copas de 9 hoyos del LB Open (excepción Juanjo 8-dic) es el course handicap de
 *   los 9 hoyos que se juegan, con el rating, el slope y el par de ESE nueve del tee del jugador: el mismo número que
 *   reparte el motor (`courseHandicapDeScoring`), nunca el de 18 partido en 2.
 * - Con la MISMA cadena del motor (`computePlayerCourseHcp`: tee manual → de la categoría → del torneo, género del
 *   jugador, guardarrail de ratings y, sin rating creíble, el índice redondeado). Nada se resuelve aparte.
 * - Al 100 %: es el hándicap de la cancha del jugador, no el de juego con el porcentaje del torneo.
 *
 * - Contra el MISMO par que el motor (`parDeLaRondaDelTorneo` con el catálogo de hoyos de la cancha y el hoyo de
 *   salida), no contra `courses.par_total` suelto: si la ficha y el catálogo difieren, el HCP escrito tiene que ser el
 *   que reparte el scorer.
 *
 * Lo que se guarda sigue siendo el índice (`players.handicap_at_registration` en un torneo WHS): el HCP escrito se
 * convierte con `indiceQueDaElHandicap` sobre esta misma ida, así la vuelta reproduce exacto el HCP escrito.
 */
import {
  computePlayerCourseHcp,
  computePlayerCourseHcpSinRedondear,
  esModoHcpWhs,
  resolveScoringCourseHcp,
  type InscritoConIndice,
  type PlayerForCourseHcp,
  type TournamentForCourseHcp,
} from './compute-player-course-hcp'
import { indiceQueDaElHandicap } from './indice-desde-course-handicap'
import { parDeLaRondaDelTorneo } from './course-handicap'
import { hcpPctDelTorneo } from './playing-handicap'
import { mitadQueSeJuega, type MitadDeLaCancha } from './hoyos-jugados'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { EscalaDelHcpVisible } from '@/golf/torneo/hcp-visible-del-torneo'

/** Lo que el cálculo necesita del inscrito, sin su índice (es lo que se varía). */
export type InscritoParaHcp = Omit<PlayerForCourseHcp, 'handicap_at_registration'>

/**
 * El torneo para el HCP visible: lo que pide el motor más la escala en que se muestra (`escalaDelHcpVisible`).
 * Obligatoria a propósito: un caller que la olvide no compila, en vez de mostrar 18 en silencio en una copa de 9.
 */
export type TorneoParaHcpVisible = TournamentForCourseHcp & { escala: EscalaDelHcpVisible }

/** Catálogo de hoyos de la cancha (`course_holes`): número y par. Vacío = la cancha no lo tiene. */
export type CatalogoDeHoyos = ReadonlyArray<{ numero: number; par: number | null }>

/**
 * Par, hoyos y mitad contra los que mide el motor en la escala visible: el par de esos hoyos del catálogo
 * (`parDeLaRondaDelTorneo`, con el hoyo de salida) o, sin catálogo, el de la ficha. Sin ninguno de los dos no se sabe la
 * escala de sus ratings y no se inventa un número.
 */
function medidaDeLaEscala(
  torneo: TorneoParaHcpVisible,
  catalogo: CatalogoDeHoyos,
): { par: number; hoyos: number; mitad: MitadDeLaCancha } | null {
  const parDeLaFicha = torneo.courses?.par_total ?? null
  if (catalogo.length === 0 && parDeLaFicha == null) return null
  const { escala } = torneo
  const hoyoInicio = escala.hoyos === 9 ? escala.hoyoInicio : 1
  return {
    par: parDeLaRondaDelTorneo([...catalogo], escala.hoyos, parDeLaFicha, hoyoInicio),
    hoyos: escala.hoyos,
    mitad: mitadQueSeJuega(hoyoInicio, escala.hoyos),
  }
}

/** HCP visible (en la escala del torneo) del inscrito con ese índice. `null` si el índice falta o el torneo no trae su cancha. */
export function hcpVisibleDelInscrito(
  indice: number | null,
  inscrito: InscritoParaHcp,
  torneo: TorneoParaHcpVisible,
  courseTees: CourseTeeRow[],
  catalogo: CatalogoDeHoyos,
): number | null {
  const m = medidaDeLaEscala(torneo, catalogo)
  if (indice == null || m == null) return null
  // `+ 0`: el redondeo deja «-0» en un plus cercano a cero y la UI lo pintaría con signo.
  return computePlayerCourseHcp({ ...inscrito, handicap_at_registration: indice }, torneo, courseTees, m.par, m.hoyos, m.mitad) + 0
}

/**
 * Índice (1 decimal) que da ese HCP visible (en la escala del torneo) con el tee del inscrito; `null` si ningún índice del rango WHS lo da o
 * el torneo no trae su cancha. Varios índices dan el mismo HCP: se elige el del centro del tramo (ver
 * `indiceQueDaElHandicap`), por eso el índice derivado es aproximado.
 */
export function indiceDesdeHcpVisibleDelInscrito(
  hcp: number,
  inscrito: InscritoParaHcp,
  torneo: TorneoParaHcpVisible,
  courseTees: CourseTeeRow[],
  catalogo: CatalogoDeHoyos,
): number | null {
  const m = medidaDeLaEscala(torneo, catalogo)
  if (m == null) return null
  const con = (indice: number) => ({ ...inscrito, handicap_at_registration: indice })
  return indiceQueDaElHandicap(
    hcp,
    (indice) => computePlayerCourseHcp(con(indice), torneo, courseTees, m.par, m.hoyos, m.mitad),
    (indice) => computePlayerCourseHcpSinRedondear(con(indice), torneo, courseTees, m.par, m.hoyos, m.mitad),
  )
}

/**
 * El dato de hándicap con que juega el inscrito: en un torneo WHS, su índice inscrito o, sin él, el de su perfil (se
 * copia a la inscripción al iniciar, `completarIndicesInscritos`); en otro modo, lo inscrito tal cual. `null` = no
 * tiene. Fuente única de esa elección para el panel (la fila de Inscritos y la tarjeta del match).
 */
export function datoDeHandicapDelInscrito(p: InscritoConIndice, hcpCalcMode: string | null | undefined): number | null {
  return p.handicap_at_registration ?? (esModoHcpWhs(hcpCalcMode) ? p.profiles?.indice ?? null : null)
}

/** El torneo para el HCP de juego: el del HCP visible más lo que decide el porcentaje (`hcpPctDelTorneo`) y el modo. */
export type TorneoParaHcpDeJuego = TorneoParaHcpVisible & {
  hcp_calc_mode: string | null
  hcp_pct?: number | null
  modo_juego?: string | null
  formato_juego?: string | null
  format?: string | null
}

/**
 * HCP DE JUEGO del inscrito en la escala visible del torneo: el que reparte los golpes de su match (inbox Juanjo 10-dic
 * e9ac46ab, «el handicap con que jugará cada jugador su match»). Es `resolveScoringCourseHcp`, el MISMO gate del
 * scorer y del board (porcentaje del torneo con un solo redondeo, WHS 6.2a), medido contra la misma escala que
 * `hcpVisibleDelInscrito`: en una copa de 9 hoyos, el course handicap del nueve que se juega. Al 100 % coincide con
 * `hcpVisibleDelInscrito`. `null` si falta el dato o, en WHS, la cancha.
 */
export function hcpDeJuegoDelInscrito(
  dato: number | null,
  inscrito: InscritoParaHcp,
  torneo: TorneoParaHcpDeJuego,
  courseTees: CourseTeeRow[],
  catalogo: CatalogoDeHoyos,
): number | null {
  if (dato == null) return null
  const m = medidaDeLaEscala(torneo, catalogo)
  // En raw lo inscrito ya es el HCP: no se mide contra la cancha (`resolveScoringCourseHcp` no usa par ni hoyos).
  if (m == null && esModoHcpWhs(torneo.hcp_calc_mode)) return null
  const medida = m ?? { par: 0, hoyos: torneo.escala.hoyos, mitad: 'front' as const }
  const jugador = { ...inscrito, handicap_at_registration: dato }
  // `+ 0`: el redondeo deja «-0» en un plus cercano a cero y la UI lo pintaría con signo.
  return resolveScoringCourseHcp(
    torneo.hcp_calc_mode, jugador, torneo, courseTees, medida.par, medida.hoyos, hcpPctDelTorneo(torneo), medida.mitad,
  ) + 0
}
