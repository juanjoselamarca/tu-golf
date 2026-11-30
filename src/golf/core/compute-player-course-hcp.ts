// src/golf/core/compute-player-course-hcp.ts
//
// Computes the WHS course handicap for a player based on their resolved tee.
// Composes resolvePlayerTee + courseHandicap18h/9h into a single call.

import { playerGenderOf, resolvePlayerTee, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { courseHandicap18hSinRedondear, courseHandicap9hSinRedondear, redondearHandicapWHS } from '@/golf/core/stroke-index'
import { HCP_PCT_DEFAULT, handicapDeJuego } from '@/golf/core/playing-handicap'
import {
  indiceDe9Hoyos,
  handicapSinDatosDeCanchaSinRedondear,
  ratingsDe9DelTee,
  type TeeRatings,
} from '@/golf/core/course-handicap'
import {
  courseRatingEnEscalaDe9,
  hoyosDeUnaVuelta,
  parDeVariasVueltas,
  parEnEscalaDe9,
  sumaDeVueltas,
  vueltasDeLaRonda,
} from '@/golf/courses/vueltas'
import { ratingEsCreible } from '@/golf/courses/rating-coherente'
import type { MitadDeLaCancha } from '@/golf/core/hoyos-jugados'

export interface PlayerForCourseHcp {
  handicap_at_registration: number | null
  tee_id: string | null
  // Default de tee por categoría (`categories.default_tee_color`, migración
  // 20260925): es el NOMBRE del tee y se resuelve por nombre en la cancha de
  // cada ronda. Opcional: los callers que no lo traen caen al tee global.
  // `gender` ('M'|'F') es el segundo eslabón del género del jugador.
  categories?: { default_tee_color: string | null; gender?: string | null } | null
  // `players.genero` ('M'|'F'), congelado al inscribirse: primer eslabón del
  // género, para elegir el tee de la fila VARONES o DAMAS (`resolvePlayerTee`).
  // Opcional: sin él y sin categoría con género, el resolver no desambigua
  // (conducta previa).
  genero?: string | null
}

export interface TournamentForCourseHcp {
  tees: string | null
  courses: { par_total: number; slope_rating: number; course_rating: number } | null
}

/**
 * CR, slope y par contra los que se mide la ronda de un jugador de torneo, con
 * la escala en que vienen. FUENTE ÚNICA: de acá sale el course handicap del
 * board (`computePlayerCourseHcp`) y el diferencial de la tarjeta que pasa al
 * historial (`guardarRondaDeTorneoEnHistorial`). Si cada uno resolviera el tee
 * y la escala por su cuenta, el golpe que el board reparte y el diferencial que
 * entra al índice saldrían de ratings distintos.
 */
export interface RatingsDeLaRonda {
  /** 9 → CR/slope/par de una vuelta de 9 hoyos; 18 → de la ronda completa. */
  escala: 9 | 18
  slope: number
  courseRating: number
  par: number
  /** Los números TAL COMO están publicados en el eslabón usado (tee o cancha), sin escalar. */
  publicado: { slope: number; courseRating: number }
}

/**
 * Cadena de eslabones (ver `computePlayerCourseHcp`): tee del jugador, ratings
 * de la cancha, y null si ninguno es creíble. Nunca inventa un número.
 */
export function ratingsDeLaRondaDelJugador(
  player: Omit<PlayerForCourseHcp, 'handicap_at_registration'>,
  tournament: TournamentForCourseHcp,
  courseTees: CourseTeeRow[],
  parTotal: number,
  holeCount: number,
  /** Mitad de una ronda de 9 (`mitadJugada` de sus hoyos): `back` mide con los ratings de la vuelta. Default `front`. */
  mitad: MitadDeLaCancha = 'front',
): RatingsDeLaRonda | null {
  // Señal de escala para el Course Rating: el par PROPIO de la cancha, no el
  // argumento `parTotal`. `parTotal` es el par de la RONDA y algunos callers ya
  // lo pasan dividido (36 para una vuelta de 9 en una cancha de 18), así que un
  // 36 es ambiguo: puede ser media cancha de 72 o una cancha de 9 hoyos reales.
  // `courses.par_total` nunca es ambiguo — es la escala en la que están
  // publicados el rating del tee y el de la cancha.
  const parDeLaCancha = tournament.courses?.par_total ?? parTotal

  // Una cancha de 9 hoyos jugada a 18 se recorre DOS VECES. Su Course Rating y
  // su par son los de UNA vuelta: hay que sumarlos, no medirlos contra 18 hoyos
  // de score. Antes esta rama comparaba el rating de 9 contra un par de 18
  // inflado a par 4, el guardarrail lo leía como dato incoherente y toda la
  // cancha caía al índice crudo — aunque su dato estuviera perfecto.
  const vueltas = vueltasDeLaRonda(hoyosDeUnaVuelta(parDeLaCancha), holeCount)
  // El par de la ronda cuando la cancha se recorre varias veces. MISMA fuente
  // que `resolverCourseData` (`parDeVariasVueltas`): el par propio de la cancha
  // por la cantidad de vueltas, no el `parTotal` que llega. Si cada motor se
  // creyera el par que le pasan, el board y la tarjeta volverían a mostrar netos
  // distintos para el mismo jugador. Ver el doc de `parDeVariasVueltas`.
  const parDeLaRonda = parDeVariasVueltas(parDeLaCancha, vueltas)

  if (courseTees.length > 0) {
    const { tee } = resolvePlayerTee({
      playerTeeId: player.tee_id,
      categoryDefaultTeeColor: player.categories?.default_tee_color ?? null,
      tournamentTeesGlobal: tournament.tees,
      courseTees,
      // WHS: el rating es el del género de quien juega. `courseTees` trae la
      // fila del torneo y su variante de género; esto elige entre las dos.
      playerGender: playerGenderOf(player),
    })

    if (tee?.slope && tee?.rating) {
      if (holeCount <= 9) {
        // Mismo criterio que `resolverCourseData` campo por campo, SALVO la mitad: acá un 9 por el 10 usa los ratings
        // de la vuelta (`mitad`); `resolverCourseData` (ronda libre, boards) todavía usa siempre los de la ida.
        // Follow-up anotado en el PR #934: portar la mitad a sus 6 llamadores y su caché.
        const { slope: slope9, courseRating: cr9 } = ratingsDe9DelTee(tee as TeeRatings, parDeLaCancha, mitad)
        const par9 = parEnEscalaDe9(parTotal)
        if (ratingEsCreible({ courseRating: cr9, par: par9, holes: 9 })) {
          return { escala: 9, slope: slope9, courseRating: cr9, par: par9, publicado: { slope: tee.slope, courseRating: tee.rating } }
        }
      } else if (vueltas > 1) {
        // Cancha de 9 jugada a 18: CR de una vuelta, sumado. El índice va ENTERO
        // (es una vuelta de 18) y el slope no se escala (es adimensional).
        const unaVuelta = ratingsDe9DelTee(tee as TeeRatings, parDeLaCancha)
        const cr = sumaDeVueltas(unaVuelta.courseRating, vueltas)
        if (ratingEsCreible({ courseRating: cr, par: parDeLaRonda, holes: holeCount })) {
          return { escala: 18, slope: unaVuelta.slope, courseRating: cr, par: parDeLaRonda, publicado: { slope: tee.slope, courseRating: tee.rating } }
        }
      } else if (ratingEsCreible({ courseRating: tee.rating, par: parTotal, holes: holeCount })) {
        return { escala: 18, slope: tee.slope, courseRating: tee.rating, par: parTotal, publicado: { slope: tee.slope, courseRating: tee.rating } }
      }
    }
  }

  // Fallback: course-level ratings
  const course = tournament.courses
  if (course?.slope_rating && course?.course_rating) {
    const delaCancha = { slope: course.slope_rating, courseRating: course.course_rating }
    if (holeCount <= 9) {
      // Halve course-level CR for 9-hole estimate — salvo que la cancha ya sea de 9.
      const cr9 = courseRatingEnEscalaDe9(course.course_rating, parDeLaCancha)
      const par9 = parEnEscalaDe9(parTotal)
      if (ratingEsCreible({ courseRating: cr9, par: par9, holes: 9 })) {
        return { escala: 9, slope: course.slope_rating, courseRating: cr9, par: par9, publicado: delaCancha }
      }
    } else if (vueltas > 1) {
      const cr = sumaDeVueltas(courseRatingEnEscalaDe9(course.course_rating, parDeLaCancha), vueltas)
      if (ratingEsCreible({ courseRating: cr, par: parDeLaRonda, holes: holeCount })) {
        return { escala: 18, slope: course.slope_rating, courseRating: cr, par: parDeLaRonda, publicado: delaCancha }
      }
    } else if (
      ratingEsCreible({ courseRating: course.course_rating, par: parTotal, holes: holeCount })
    ) {
      return { escala: 18, slope: course.slope_rating, courseRating: course.course_rating, par: parTotal, publicado: delaCancha }
    }
  }

  return null
}

/**
 * Compute course handicap for a player using their resolved tee's slope/CR.
 * Fallback chain:
 *   1. Resolved tee slope/CR (manual → category → global)
 *   2. Course-level slope/CR (from tournament.courses)
 *   3. Camino seguro: el índice del jugador (la mitad si son 9 hoyos)
 *
 * GUARDARRAIL: cada eslabón se usa SÓLO si su rating es creíble contra el par
 * a la misma escala (ver `@/golf/courses/rating-coherente`). Un rating que
 * miente no se usa: se pasa al siguiente eslabón, y si ninguno sirve se cae al
 * camino seguro. Nunca se inventa un número.
 *
 * Ejemplo real: C.G. Río Blanco (par 35) tiene sus 3 tees con rating 55 —
 * cargado en escala de 18 hoyos porque la validación de la base rechaza el
 * rating real de 9 (~35). Sin guardarrail, un jugador de índice 12 recibía
 * `round(6 × 113/113 + (55 − 35))` = +26 golpes en una vuelta de 9 hoyos.
 */
export function computePlayerCourseHcp(
  player: PlayerForCourseHcp,
  tournament: TournamentForCourseHcp,
  courseTees: CourseTeeRow[],
  parTotal: number,
  holeCount: number,
  /** Mitad de una ronda de 9 (`mitadJugada` de sus hoyos): `back` mide con los ratings de la vuelta. Default `front`. */
  mitad: MitadDeLaCancha = 'front',
): number {
  return redondearHandicapWHS(computePlayerCourseHcpSinRedondear(player, tournament, courseTees, parTotal, holeCount, mitad))
}

/**
 * La misma cadena de `computePlayerCourseHcp`, antes del redondeo final. Existe
 * porque el handicap de juego de un torneo (WHS Regla 6.2a) se calcula sobre el
 * course handicap SIN redondear: redondear dos veces cambia el resultado
 * ~25 % de las veces (Aclaración 6.2a/1). `computePlayerCourseHcp` es
 * exactamente `redondearHandicapWHS` de esta: un solo camino, dos salidas.
 */
export function computePlayerCourseHcpSinRedondear(
  player: PlayerForCourseHcp,
  tournament: TournamentForCourseHcp,
  courseTees: CourseTeeRow[],
  parTotal: number,
  holeCount: number,
  /** Mitad de una ronda de 9 (`mitadJugada` de sus hoyos): `back` mide con los ratings de la vuelta. Default `front`. */
  mitad: MitadDeLaCancha = 'front',
): number {
  const index = handicapInscrito(player)
  const r = ratingsDeLaRondaDelJugador(player, tournament, courseTees, parTotal, holeCount, mitad)
  if (!r) return handicapSinDatosDeCanchaSinRedondear(index, holeCount <= 9)
  return r.escala === 9
    ? courseHandicap9hSinRedondear(indiceDe9Hoyos(index), r.slope, r.courseRating, r.par)
    : courseHandicap18hSinRedondear(index, r.slope, r.courseRating, r.par)
}

/**
 * Gate del cálculo de neto por torneo (decisión Juanjo 28-may-2026).
 *
 * PR #73 (tee-por-admin) cableó el neto a course handicap WHS para todos los torneos,
 * lo que alteraría el neto de torneos in_progress a mitad de evento. Decisión: WHS solo
 * para torneos NUEVOS; los existentes congelan el cálculo previo (índice crudo).
 *
 * - mode === 'whs'  → course handicap WHS por tee (computePlayerCourseHcp).
 * - cualquier otro  → índice crudo (handicap_at_registration). Default seguro: si la
 *   columna falta/llega null, no se altera el comportamiento histórico del torneo.
 *
 * MULTI-RONDA en modo `raw`: `handicap_at_registration` es un course handicap
 * CONGELADO al inscribirse, calculado con la cancha de la RONDA 1 (así lo
 * escriben los caminos de inscripción). En un torneo raw con canchas distintas
 * por ronda, la ronda 2 reparte ese mismo número — no se recalcula. Es la
 * semántica de `raw` ("lo que quedó inscrito manda"); la que sigue a la cancha
 * de cada ronda es `whs`, el default de los torneos nuevos.
 */
/**
 * ¿El torneo calcula el handicap con WHS (`tournaments.hcp_calc_mode = 'whs'`)?
 * Sólo entonces `players.handicap_at_registration` es un ÍNDICE; en cualquier
 * otro modo (raw, legacy o null) es un course handicap ya convertido al
 * inscribirse. Fuente única del gate.
 */
export function esModoHcpWhs(mode: string | null | undefined): boolean {
  return mode === 'whs'
}

/**
 * HANDICAP DE JUEGO del torneo (`hcpPct`, ya pasado por `hcpPctEfectivo`): el
 * porcentaje se aplica ACÁ y en ningún otro lado, con `handicapDeJuego` (WHS
 * Regla 6.2a: CH sin redondear × asignación, un solo redondeo). Todo lo que
 * reparte golpes de un torneo —scorers, servidor, board, GWI— pasa por este gate,
 * así que todos ven el mismo número. Obligatorio a propósito: un caller que lo
 * olvide no compila, en vez de jugar en silencio al 100 %.
 *
 * Al 100 % el resultado es idéntico al de antes de existir el porcentaje: en WHS
 * `handicapDeJuego(x, 100) === redondearHandicapWHS(x) === computePlayerCourseHcp`; en raw
 * se devuelve el dato inscrito tal cual (sin redondearlo), como siempre.
 */
export function resolveScoringCourseHcp(
  mode: string | null | undefined,
  player: PlayerForCourseHcp,
  tournament: TournamentForCourseHcp,
  courseTees: CourseTeeRow[],
  parTotal: number,
  holeCount: number,
  hcpPct: number,
  /** Ver `ratingsDeLaRondaDelJugador`. */
  mitad: MitadDeLaCancha = 'front',
): number {
  if (!esModoHcpWhs(mode)) {
    const inscrito = handicapInscrito(player)
    return hcpPct === HCP_PCT_DEFAULT ? inscrito : handicapDeJuego(inscrito, hcpPct)
  }
  return handicapDeJuego(
    courseHandicapSinRedondearDelTorneo(mode, player, tournament, courseTees, parTotal, holeCount, mitad),
    hcpPct,
  )
}

/**
 * Lo que quedó inscrito del jugador (`players.handicap_at_registration`): en un
 * torneo WHS es su índice; en raw/legacy, un course handicap ya convertido.
 * Sin dato → 0. Fuente única de ese `?? 0`.
 */
export function handicapInscrito(player: Pick<PlayerForCourseHcp, 'handicap_at_registration'>): number {
  return player.handicap_at_registration ?? 0
}

/** Lo que `sinIndiceEnNingunaParte` necesita de un inscrito. `StartPlayer` lo cumple. */
export interface InscritoConIndice {
  handicap_at_registration: number | null
  profiles?: { indice?: number | null } | null
}

/**
 * Al inscrito le falta el dato que lo hace puntuar bien: el aviso de inicio lo nombra.
 * - WHS: sin índice inscrito NI en el perfil (el del perfil se copia a la
 *   inscripción al iniciar con `completarIndicesInscritos`); juega con índice 0.
 * - Otro modo (raw): sin hándicap inscrito, tenga o no índice en el perfil. En raw
 *   nadie copia el perfil a la inscripción: la tarjeta del grupo toma el índice del
 *   perfil (`handicapDeLaTarjeta`) y lo que pasa por `handicapInscrito` toma 0, así
 *   que se avisa para que lo carguen (unificar esa fuente es otro PR).
 * Un 0 tipeado (invitado scratch) SÍ es un valor: no cuenta.
 */
export function sinIndiceEnNingunaParte(player: InscritoConIndice, hcpCalcMode: string | null | undefined): boolean {
  if (player.handicap_at_registration != null) return false
  return esModoHcpWhs(hcpCalcMode) ? player.profiles?.indice == null : true
}

/**
 * Course handicap del jugador en el torneo, SIN redondear y SIN el porcentaje
 * del torneo: la materia prima del handicap de juego individual
 * (`resolveScoringCourseHcp`) y del handicap de equipo (scramble/foursome,
 * `handicapDeEquipo`), que aplica sus propios porcentajes sobre esto (WHS 6.2a:
 * un solo redondeo, al final).
 *
 * Mismo gate que el individual: en WHS se calcula con el tee del jugador; en
 * cualquier otro modo se usa lo inscrito tal cual.
 */
export function courseHandicapSinRedondearDelTorneo(
  mode: string | null | undefined,
  player: PlayerForCourseHcp,
  tournament: TournamentForCourseHcp,
  courseTees: CourseTeeRow[],
  parTotal: number,
  holeCount: number,
  /** Mitad de una ronda de 9 (`mitadJugada` de sus hoyos): `back` mide con los ratings de la vuelta. Default `front`. */
  mitad: MitadDeLaCancha = 'front',
): number {
  if (!esModoHcpWhs(mode)) return handicapInscrito(player)
  return computePlayerCourseHcpSinRedondear(player, tournament, courseTees, parTotal, holeCount, mitad)
}
